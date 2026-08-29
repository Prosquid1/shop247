// Builds the storefront product list from real Google Shopping data.
//
// SerpApi finds candidate listings that meet our hard requirements (price,
// London/UK availability). Gemini never searches the web or invents a
// listing — it only validates the real candidates against our requirements,
// rejects anything that isn't a genuine walk-in-purchasable product from a
// legitimate UK retailer, and cleans up the display name/summary.
//
// Usage: node scripts/generate-catalog.mjs [--out <path>] [--dry-run]
import { writeFile } from "node:fs/promises";
import { GoogleGenAI } from "@google/genai";

const SERPAPI_API_KEY = process.env.SERPAPI_API_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const MIN_PRICE_PENCE = Number(process.env.SHOP_MIN_PRODUCT_PRICE_PENCE || 20_000);
const LOCATION = process.env.SHOP_TARGET_LOCATION || "London, United Kingdom";
const RESULTS_PER_QUERY = 2;

if (!SERPAPI_API_KEY) {
  throw new Error("SERPAPI_API_KEY is required to generate the catalogue.");
}
if (!GEMINI_API_KEY) {
  throw new Error("GEMINI_API_KEY is required to generate the catalogue.");
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const outFlagIndex = args.indexOf("--out");
const outPath = outFlagIndex >= 0 ? args[outFlagIndex + 1] : null;

// Broad, high-traffic category searches. Google Shopping has no "trending"
// endpoint, so demand is approximated from real listing review counts below.
const SEED_QUERIES = [
  { category: "Premium Audio", query: "wireless noise cancelling headphones", packageSize: "m" },
  { category: "Premium Audio", query: "portable bluetooth speaker", packageSize: "l" },
  { category: "Gaming", query: "games console", packageSize: "l" },
  { category: "Gaming", query: "VR headset", packageSize: "m" },
  { category: "Wearables", query: "smartwatch", packageSize: "s" },
  { category: "Tablets", query: "tablet", packageSize: "m" },
  { category: "Laptops", query: "laptop", packageSize: "m" },
  { category: "Cameras", query: "action camera", packageSize: "s" },
  { category: "Cameras", query: "mirrorless camera", packageSize: "m" },
  { category: "Beauty Tech", query: "hair styler", packageSize: "m" },
  { category: "Home Tech", query: "cordless vacuum cleaner", packageSize: "xl" },
  { category: "Kitchen Tech", query: "espresso machine", packageSize: "xl" },
];

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

async function searchGoogleShopping(query) {
  const params = new URLSearchParams({
    engine: "google_shopping",
    q: query,
    location: LOCATION,
    google_domain: "google.co.uk",
    gl: "uk",
    hl: "en",
    api_key: SERPAPI_API_KEY,
  });

  const response = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`Google Shopping search failed for "${query}": ${response.status}`);
  }

  const data = await response.json();
  return data.shopping_results || [];
}

async function resolveDirectLink(candidate) {
  if (!candidate.immersiveToken) return null;

  try {
    const params = new URLSearchParams({
      engine: "google_immersive_product",
      page_token: candidate.immersiveToken,
      api_key: SERPAPI_API_KEY,
    });

    const response = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
      signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) return null;

    const data = await response.json();
    const stores = data.product_results?.stores || [];
    const matchingStore =
      stores.find((store) => store.name?.toLowerCase().includes(String(candidate.source).toLowerCase())) ||
      stores[0];

    return matchingStore?.link || null;
  } catch {
    return null;
  }
}

async function findCandidatesForSeed(seed) {
  const results = await searchGoogleShopping(seed.query);

  const qualified = results.filter(
    (item) =>
      typeof item.title === "string" &&
      typeof item.source === "string" &&
      typeof item.product_link === "string" &&
      typeof item.extracted_price === "number" &&
      Math.round(item.extracted_price * 100) >= MIN_PRICE_PENCE &&
      !item.second_hand_condition,
  );

  const ranked = qualified
    .map((item) => ({
      item,
      // Demand proxy: review volume, boosted when Google marks it as
      // physically available in shop (a real London-pickup signal).
      demandScore:
        (item.reviews || 0) + (item.extensions?.some((ext) => /in shop/i.test(ext)) ? 5000 : 0),
    }))
    .sort((a, b) => b.demandScore - a.demandScore)
    .map(({ item }) => item);

  return ranked.slice(0, RESULTS_PER_QUERY).map((item) => ({
    seedCategory: seed.category,
    packageSize: seed.packageSize,
    title: item.title,
    source: item.source,
    pricePence: Math.round(item.extracted_price * 100),
    reviews: item.reviews || 0,
    rating: item.rating,
    thumbnail: item.thumbnail,
    immersiveToken: item.immersive_product_page_token,
    fallbackUrl: item.product_link,
  }));
}

function buildValidationPrompt(candidates) {
  const listing = candidates
    .map(
      (candidate, index) =>
        `${index}. [${candidate.seedCategory}] "${candidate.title}" — sold by ${candidate.source} — £${(candidate.pricePence / 100).toFixed(2)} — ${candidate.reviews} reviews${candidate.rating ? `, ${candidate.rating}★` : ""}`,
    )
    .join("\n");

  return `You are building a real product catalogue for a London same-day pickup-and-deliver store. Every candidate below is a REAL Google Shopping result — you must not invent or substitute a different product, price, or retailer.

Requirements for inclusion:
- Must be a specific, genuine, physical retail product (not an accessory, case, warranty, subscription, or open bundle of unrelated items).
- Must be priced at £${MIN_PRICE_PENCE / 100} or more (already filtered, but reject anything that looks miscategorised or bundled to inflate price).
- Must be sold by a legitimate, well known UK retail chain capable of walk-in or click-and-collect pickup (e.g. Argos, Currys, John Lewis, Very, official brand stores). Reject marketplace reseller or private-seller listings (eBay individual sellers, unfamiliar drop-shipping sites) even if cheap.
- Treat higher review counts/ratings as a sign the item is fast-moving and in demand, not just available.

Candidates:
${listing}

For every candidate index, return a verdict. Return exactly this JSON shape and nothing else:
{
  "verdicts": [
    { "index": 0, "approved": true, "cleanName": "Sony WH-1000XM6 Wireless Headphones", "cleanSummary": "One short customer-facing sentence.", "reason": "One short sentence." }
  ]
}`;
}

async function askGeminiToValidate(candidates) {
  const gemini = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

  const response = await gemini.models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-3.6-flash",
    contents: buildValidationPrompt(candidates),
    config: {
      maxOutputTokens: 4096,
      responseMimeType: "application/json",
      temperature: 0.1,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini did not return a validation result.");
  }

  return JSON.parse(text);
}

// Send247 only exposes four generic parcel categories (Documents, Other,
// Food, Returns) — general retail merchandise maps to "Other".
const PACKAGE_CATEGORY_ID = "7e100416-a6c1-4df4-a63e-7731afa78b94";

function deliveryFeePence(packageSize) {
  return { s: 600, m: 700, l: 900, xl: 1200 }[packageSize];
}

async function main() {
  console.log(`Searching Google Shopping across ${SEED_QUERIES.length} categories...`);
  const candidateLists = [];
  const BATCH_SIZE = 4;
  for (let i = 0; i < SEED_QUERIES.length; i += BATCH_SIZE) {
    const batch = SEED_QUERIES.slice(i, i + BATCH_SIZE);
    candidateLists.push(...(await Promise.all(batch.map(findCandidatesForSeed))));
  }
  const candidates = candidateLists.flat();
  console.log(`Found ${candidates.length} price/condition-qualified candidates.`);

  if (candidates.length === 0) {
    throw new Error("No candidates met the price and condition requirements.");
  }

  console.log("Asking Gemini to validate against our requirements...");
  const { verdicts } = await askGeminiToValidate(candidates);

  const approved = verdicts
    .filter((verdict) => verdict.approved && candidates[verdict.index])
    .map((verdict) => ({ ...candidates[verdict.index], ...verdict }));
  const lastPulledAt = new Date().toISOString();

  console.log(`Gemini approved ${approved.length} of ${candidates.length} candidates. Resolving direct retailer links...`);

  const seenSlugs = new Set();
  const products = [];

  for (const candidate of approved) {
    const displayName = candidate.cleanName || candidate.title;
    const slug = slugify(displayName);

    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const directLink = await resolveDirectLink(candidate);
    const productUrl = directLink || candidate.fallbackUrl;
    const storeId = slugify(candidate.source) || "unknown-store";
    const summary = (candidate.cleanSummary || `${displayName}, ready for same-day pickup and delivery.`).replace(/\.+$/, "");

    products.push({
      id: slug,
      slug,
      name: displayName,
      category: candidate.seedCategory,
      summary: `${summary}.`,
      description: `${summary}. We confirm live price and availability with ${candidate.source} before checkout and arrange a Send247 courier once the order is accepted.`,
      image: candidate.thumbnail,
      ratingAverage:
        typeof candidate.rating === "number" &&
        candidate.rating >= 0 &&
        candidate.rating <= 5
          ? candidate.rating
          : undefined,
      ratingCount:
        Number.isInteger(candidate.reviews) && candidate.reviews > 0
          ? candidate.reviews
          : undefined,
      lastPulledAt,
      active: true,
      defaultPricePence: candidate.pricePence,
      deliveryFeePence: deliveryFeePence(candidate.packageSize),
      packageSize: candidate.packageSize,
      packageCategoryId: PACKAGE_CATEGORY_ID,
      sources: [
        {
          storeId,
          branchIds: [],
          retailerProductId: slug,
          productUrl,
          imageUrl: candidate.thumbnail,
          ratingAverage:
            typeof candidate.rating === "number" &&
            candidate.rating >= 0 &&
            candidate.rating <= 5
              ? candidate.rating
              : undefined,
          ratingCount:
            Number.isInteger(candidate.reviews) && candidate.reviews > 0
              ? candidate.reviews
              : undefined,
          lastPulledAt,
          priority: 1,
          enabled: true,
        },
      ],
    });
  }

  console.log(`Built ${products.length} catalogue products.`);

  const fileContents = `// Generated by \`npm run catalog:generate\` — do not hand-edit.
// SerpApi (Google Shopping) finds real candidate listings that meet our
// price and location requirements; Gemini validates, cleans, and ranks
// those results. Nothing in this file is invented by AI.
import type { Product } from "./schema";

export const sourcedProducts: Product[] = ${JSON.stringify(products, null, 2)};
`;

  if (dryRun) {
    console.log("--dry-run set, not writing to disk. Preview:");
    console.log(fileContents.slice(0, 2000));
    return;
  }

  const destination = outPath
    ? new URL(outPath, `file://${process.cwd()}/`)
    : new URL("../src/server/shop/catalog/sourced-products.ts", import.meta.url);

  await writeFile(destination, fileContents);
  console.log(`Wrote ${products.length} products to ${destination.pathname}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
