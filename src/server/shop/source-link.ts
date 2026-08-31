import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";

import { z } from "zod";

import {
  extractJson,
  findNearestBranch,
  getGeminiClient,
  buildCandidateFallbackOrder,
  explainShoppingCandidateRejections,
  geminiTimeoutMs,
  isKnownOnlineOnlyRetailer,
  resolveDirectRetailerLink,
  resolveProductNameFromUrl,
  retailerHasLondonPresence,
  searchGoogleShoppingByQueryWithDiagnostics,
  slugify,
  type RetailerBranch,
  type ShoppingCandidate,
} from "./providers/gemini-search";
import { meetsMinimumProductPrice, MIN_PRODUCT_PRICE_PENCE } from "./product-policy";
import { hashToken, requireProductionSecret, secureEqual } from "./security";
import type { Product } from "./catalog/schema";

const SOURCE_TOKEN_TTL_MS = 30 * 60 * 1000;
const DEFAULT_PACKAGE_CATEGORY_ID = "7e100416-a6c1-4df4-a63e-7731afa78b94";

const imageAssetSchema = z.union([z.string().url(), z.string().regex(/^\/.+/)]);

const sourcedRetailerCandidateSchema = z.object({
  retailerName: z.string().min(1),
  retailerProductId: z.string().min(1),
  productUrl: z.string().url(),
  evidence: z.string().optional(),
  pricePence: z.number().int().min(MIN_PRODUCT_PRICE_PENCE),
  image: imageAssetSchema.optional(),
  ratingAverage: z.number().min(0).max(5).optional(),
  ratingCount: z.number().int().nonnegative().optional(),
});

const sourcedProductPayloadSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  summary: z.string().min(1),
  description: z.string().min(1),
  image: imageAssetSchema,
  ratingAverage: z.number().min(0).max(5).optional(),
  ratingCount: z.number().int().nonnegative().optional(),
  lastPulledAt: z.string().datetime(),
  defaultPricePence: z.number().int().min(MIN_PRODUCT_PRICE_PENCE),
  deliveryFeePence: z.number().int().nonnegative(),
  packageSize: z.enum(["s", "m", "l", "xl"]),
  packageCategoryId: z.string().min(1),
  specs: z
    .array(z.object({ label: z.string().min(1).max(40), value: z.string().min(1).max(80) }))
    .max(6)
    .optional(),
  source: z.object({
    retailerName: z.string().min(1),
    retailerProductId: z.string().min(1),
    productUrl: z.string().url(),
    submittedUrl: z.string().url(),
    evidence: z.string().optional(),
  }),
  fallbackSources: z.array(sourcedRetailerCandidateSchema).optional(),
  issuedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});

export type SourcedProductPayload = z.infer<typeof sourcedProductPayloadSchema>;

type ProductPageSnapshot = {
  submittedUrl: string;
  title: string;
  siteName?: string;
  description?: string;
  image?: string;
  // false when the retailer blocked our fetch (e.g. 403) and the title was
  // recovered from the URL rather than the real page.
  readable: boolean;
};

// Generic path words that carry no product identity on their own.
const GENERIC_QUERY_WORDS = new Set([
  "product",
  "products",
  "item",
  "items",
  "buy",
  "shop",
  "store",
  "p",
  "gp",
  "dp",
  "home",
  "index",
  "en",
  "uk",
  "gb",
]);

// A sourcing query is too weak to search when it has fewer than two meaningful
// words left after dropping generic tokens (e.g. Argos "/product/1346275"
// collapses to just "product").
function isWeakSourcingQuery(title: string) {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return true;

  const meaningfulWords = cleaned
    .split(" ")
    .filter((word) => word && !GENERIC_QUERY_WORDS.has(word));

  return meaningfulWords.length < 2;
}

// General-merchandise UK retailers with physical stores, used to bias a
// fallback search toward walk-in pickup options for the exact product.
const PICKUP_QUERY_RETAILERS = ["Argos", "John Lewis", "Currys", "Smyths", "GAME"];

function cleanProductQuery(value: string) {
  return value
    .replace(/\|.*$/, "") // drop trailing " | See Price" style suffixes
    .replace(/[®™]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// When the pasted link is an online-only retailer, re-query Google Shopping for
// the same product but nudged toward pickup-capable retailers.
function buildPickupBiasedQuery(productName: string) {
  return `${cleanProductQuery(productName)} ${PICKUP_QUERY_RETAILERS.join(" ")}`.trim();
}

// Customer-facing labels must not read like a scraped merchant handle: drop
// "online", domain suffixes, and "- X Seller" tails, and tidy the spacing.
function tidyRetailerName(name: string) {
  const tidied = name
    .replace(/\s*[-–—|]\s*[^-–—|]*\b(seller|marketplace)\b.*$/i, "")
    .replace(/\.(co\.uk|com|uk|net|store)\b/gi, "")
    .replace(/\bonline\b/gi, "")
    .replace(/\s*[-–—|]\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return tidied || name;
}

function pastedBrandFromUrl(url: URL) {
  return url.hostname.replace(/^www\./, "").split(".")[0] || "";
}

function normalizeRetailerForPreference(value: string) {
  return tidyRetailerName(value)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function retailerPreferenceKeys(page: ProductPageSnapshot, submittedUrl: URL) {
  return [page.siteName, pastedBrandFromUrl(submittedUrl)]
    .map((value) => normalizeRetailerForPreference(value || ""))
    .filter((value) => value.length >= 3);
}

function candidateMatchesSubmittedRetailer(
  candidate: ShoppingCandidate,
  page: ProductPageSnapshot,
  submittedUrl: URL,
) {
  const source = normalizeRetailerForPreference(candidate.source);
  const keys = retailerPreferenceKeys(page, submittedUrl);

  return keys.some((key) => source === key || source.includes(key) || key.includes(source));
}

function productIdentityTokens(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(
      (word) =>
        word.length >= 3 &&
        !GENERIC_QUERY_WORDS.has(word) &&
        !["fresh", "frozen", "delivery", "online", "shop", "store"].includes(word),
    );
}

function looksLikeSameSubmittedProduct(
  candidate: ShoppingCandidate,
  page: ProductPageSnapshot,
) {
  const pageTokens = new Set(productIdentityTokens(`${page.title} ${page.description || ""}`));
  if (!pageTokens.size) return false;

  const candidateTokens = new Set(productIdentityTokens(candidate.title));
  const overlap = Array.from(pageTokens).filter((token) => candidateTokens.has(token));

  return overlap.length >= Math.min(2, pageTokens.size);
}

function preferSubmittedRetailerCandidate(
  candidateOrder: ShoppingCandidate[],
  candidates: ShoppingCandidate[],
  page: ProductPageSnapshot,
  submittedUrl: URL,
) {
  if (!page.readable) return candidateOrder;

  const preferred = candidates.find(
    (candidate) =>
      meetsMinimumProductPrice(candidate.pricePence) &&
      candidateMatchesSubmittedRetailer(candidate, page, submittedUrl) &&
      looksLikeSameSubmittedProduct(candidate, page),
  );

  if (!preferred) return candidateOrder;

  return [
    preferred,
    ...candidateOrder.filter((candidate) => candidate.productUrl !== preferred.productUrl),
  ];
}

// Strip any mention of the retailer(s) from customer-facing copy so the blurb
// never contradicts (or exposes) the pickup store.
function stripRetailerMentions(text: string, retailers: string[]) {
  let cleaned = text;

  for (const raw of retailers) {
    const retailer = (raw || "").trim();
    if (retailer.length < 3) continue;

    const escaped = retailer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cleaned = cleaned
      .replace(
        new RegExp(`\\s*\\b(?:from|at|by|via|on|through|sold by)\\b\\s+${escaped}\\b`, "gi"),
        "",
      )
      .replace(new RegExp(`\\b${escaped}\\b`, "gi"), "");
  }

  return cleaned
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,;])/g, "$1")
    .replace(/(^[\s,.;–—-]+)|([\s,;–—-]+$)/g, "")
    .trim();
}

type ProductSpec = { label: string; value: string };

function sanitizeSpecs(
  specs: Array<{ label?: string; value?: string }> | undefined,
): ProductSpec[] | undefined {
  if (!Array.isArray(specs)) return undefined;

  const cleaned = specs
    .map((spec) => ({
      label: (spec.label || "").trim().slice(0, 40),
      value: (spec.value || "").trim().slice(0, 80),
    }))
    .filter((spec) => spec.label && spec.value);

  return cleaned.length ? cleaned.slice(0, 6) : undefined;
}

type GeminiSourceVerdict = {
  found: boolean;
  candidateIndex?: number;
  alternativeCandidateIndexes?: number[];
  name?: string;
  summary?: string;
  category?: string;
  packageSize?: Product["packageSize"];
  evidence?: string;
  specs?: Array<{ label?: string; value?: string }>;
};

function getSourceSecret() {
  return (
    process.env.SHOP_SOURCE_SIGNING_SECRET ||
    process.env.SHOP_QUOTE_SIGNING_SECRET ||
    requireProductionSecret(
      "SHOP_SOURCE_SIGNING_SECRET",
      "dev-store-send247-source-secret",
    )
  );
}

function sign(payload: string) {
  return crypto
    .createHmac("sha256", getSourceSecret())
    .update(payload)
    .digest("base64url");
}

function decodeHtml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function getMetaContent(html: string, property: string) {
  const metaTags = html.match(/<meta[^>]+>/gi) || [];

  for (const tag of metaTags) {
    const propertyMatch = tag.match(/(?:property|name)=["']([^"']+)["']/i);
    if (propertyMatch?.[1] !== property) continue;

    return tag.match(/content=["']([^"']+)["']/i)?.[1];
  }

  return undefined;
}

function getTitle(html: string) {
  return (
    getMetaContent(html, "og:title") ||
    getMetaContent(html, "twitter:title") ||
    html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]
  );
}

function normalizeHttpsUrl(value?: string) {
  if (!value) return undefined;

  try {
    const url = new URL(decodeHtml(value));
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function fallbackTitleFromUrl(url: URL) {
  const parts = url.pathname
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part).replace(/[-_]+/g, " "))
    .filter((part) => !/^\d+$/.test(part));

  return parts.at(-1) || url.hostname.replace(/^www\./, "");
}

const DIRECT_FETCH_USER_AGENT =
  "Mozilla/5.0 (compatible; Send247ProductSourcing/1.0; +https://send247.uk)";

async function fetchDirect(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      headers: { "User-Agent": DIRECT_FETCH_USER_AGENT },
    });

    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

// Optional scraper/proxy provider (route "B") for retailers that block direct
// reads (e.g. Argos returns 403 to datacenter IPs). Off by default; enable with
// SHOP_SCRAPER_ENABLED=true and configure SHOP_SCRAPER_ENDPOINT (a base URL that
// accepts ?url=) plus SHOP_SCRAPER_API_KEY. Uses a ScraperAPI-style request
// shape; set SHOP_SCRAPER_RENDER=true for providers that need JS rendering.
async function fetchViaScraper(url: string): Promise<string | null> {
  if (process.env.SHOP_SCRAPER_ENABLED !== "true") return null;

  const endpoint = process.env.SHOP_SCRAPER_ENDPOINT;
  const apiKey = process.env.SHOP_SCRAPER_API_KEY;
  if (!endpoint || !apiKey) return null;

  try {
    const scraperUrl = new URL(endpoint);
    scraperUrl.searchParams.set("api_key", apiKey);
    scraperUrl.searchParams.set("url", url);
    if (process.env.SHOP_SCRAPER_RENDER === "true") {
      scraperUrl.searchParams.set("render", "true");
    }

    const response = await fetch(scraperUrl.toString(), {
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });

    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

const BROWSER_FETCH_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// Headless-browser fallback (route "C") for pages a plain fetch can't read:
// retailers that 403 datacenter IPs (e.g. Argos), Cloudflare interstitials, or
// listings whose <title>/og: tags are only filled in by client-side JS. Off by
// default — enable with SHOP_BROWSER_FETCH_ENABLED=true on a host that can run
// Chromium (i.e. not Vercel serverless). Requires the optional `playwright`
// dependency plus `npx playwright install chromium`.
//
// The context is *persistent*: cookies and cache live in a user-data dir on
// disk (SHOP_BROWSER_PROFILE_DIR, default <tmp>/send247-sourcing-browser-
// profile) and survive process restarts, so a Cloudflare / bot-management
// clearance already earned (cf_clearance, __cf_bm) is reused instead of every
// fetch arriving cold and tripping a fresh challenge. One context is shared
// across all sourcing requests; each fetch runs in its own page (tab).
// NOTE: Chromium locks the profile dir, so only one process may use a given
// SHOP_BROWSER_PROFILE_DIR at a time — give clustered workers distinct dirs.
type PlaywrightContext = import("playwright").BrowserContext;

let browserContextPromise: Promise<PlaywrightContext | null> | null = null;

function browserProfileDir() {
  return (
    process.env.SHOP_BROWSER_PROFILE_DIR ||
    path.join(os.tmpdir(), "send247-sourcing-browser-profile")
  );
}

async function getSharedBrowserContext(): Promise<PlaywrightContext | null> {
  if (!browserContextPromise) {
    browserContextPromise = (async () => {
      try {
        const { chromium } = await import("playwright");
        // Headless in normal operation; set SHOP_BROWSER_FETCH_HEADLESS=false to
        // watch the fetch in a real window while debugging a stubborn retailer.
        const headless = process.env.SHOP_BROWSER_FETCH_HEADLESS !== "false";
        const context = await chromium.launchPersistentContext(
          browserProfileDir(),
          {
            headless,
            slowMo: headless ? 0 : 250,
            userAgent: BROWSER_FETCH_USER_AGENT,
            locale: "en-GB",
            timezoneId: "Europe/London",
            viewport: { width: 1280, height: 800 },
            extraHTTPHeaders: { "Accept-Language": "en-GB,en;q=0.9" },
            // Trim the most obvious "I am automated" tells so bot-management
            // fingerprinting is less likely to challenge us in the first place.
            args: ["--disable-blink-features=AutomationControlled"],
            ignoreDefaultArgs: ["--enable-automation"],
          },
        );

        // If the browser exits (crash, host shutdown, stale profile lock),
        // drop the cached handle so the next call relaunches cleanly.
        context.on("close", () => {
          browserContextPromise = null;
        });

        return context;
      } catch {
        browserContextPromise = null;
        return null;
      }
    })();
  }

  return browserContextPromise;
}

async function fetchViaPlaywright(url: string): Promise<string | null> {
  if (process.env.SHOP_BROWSER_FETCH_ENABLED !== "true") return null;

  const context = await getSharedBrowserContext();
  if (!context) return null;

  let page: import("playwright").Page | null = null;

  try {
    page = await context.newPage();
    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 15_000,
    });

    // A hard block (403/429/503) still returns markup, but it's the block page
    // rather than the product — treat it as unreadable so the caller falls
    // through to the next route (or to the Gemini URL resolver).
    if (response && response.status() >= 400) return null;

    return await page.content();
  } catch {
    return null;
  } finally {
    await page?.close().catch(() => {});
  }
}

async function fetchProductHtml(url: string): Promise<string | null> {
  return (
    (await fetchDirect(url)) ??
    (await fetchViaPlaywright(url)) ??
    (await fetchViaScraper(url))
  );
}

async function readProductPage(url: URL): Promise<ProductPageSnapshot> {
  const html = await fetchProductHtml(url.toString());

  if (!html) {
    return {
      submittedUrl: url.toString(),
      title: fallbackTitleFromUrl(url).slice(0, 180),
      readable: false,
    };
  }

  const title = getTitle(html);
  const siteName =
    getMetaContent(html, "og:site_name") ||
    getMetaContent(html, "application-name") ||
    getMetaContent(html, "apple-mobile-web-app-title");
  const description =
    getMetaContent(html, "description") ||
    getMetaContent(html, "og:description") ||
    getMetaContent(html, "twitter:description");
  const image =
    getMetaContent(html, "og:image") || getMetaContent(html, "twitter:image");

  return {
    submittedUrl: url.toString(),
    title: decodeHtml(title || fallbackTitleFromUrl(url)).slice(0, 180),
    siteName: siteName ? decodeHtml(siteName).slice(0, 80) : undefined,
    description: description ? decodeHtml(description).slice(0, 240) : undefined,
    image: normalizeHttpsUrl(image),
    readable: Boolean(title),
  };
}

function buildSourcingPrompt(
  page: ProductPageSnapshot,
  candidates: ShoppingCandidate[],
  requirePhysicalPickup: boolean,
) {
  const listing = candidates
    .map(
      (candidate, index) =>
        `${index}. "${candidate.title}" — ${candidate.source} — £${(candidate.pricePence / 100).toFixed(2)} (${candidate.inShop ? "Google Shopping includes an in-shop hint" : "no in-shop hint from Google Shopping"})`,
    )
    .join("\n");

  const pickupRules = requirePhysicalPickup
    ? `- You, not the Google Shopping in-shop hint, must decide whether the retailer is suitable for physical pickup.
- Only accept retailers that operate physical stores where Send247 could realistically send a courier to walk in, pay, and collect the item.
- Reject online-only retailers, marketplaces, private sellers, dropshippers, or retailers without a realistic UK physical-store pickup route.
- Add alternativeCandidateIndexes only for other candidates that are the same product and also physical-pickup suitable.`
    : `- Do NOT judge whether the retailer has a physical shop; a separate step verifies that. Focus only on product match.
- Still reject online marketplaces and resellers of used goods (e.g. eBay, Amazon Marketplace sellers, Back Market), private sellers, and rental/subscription listings.
- Add alternativeCandidateIndexes for every other candidate that is genuinely the same product, sold new, ordered best match first.`;

  return `You are helping Send247 source a product from real Google Shopping results for same-day London pickup and delivery.

The customer pasted this product link:
- URL: ${page.submittedUrl}
- Page site: ${page.siteName || "Not available"}
- Page title: ${page.title}
- Page description: ${page.description || "Not available"}

Google Shopping candidates:
${listing}

Rules:
- Select the candidate that best matches the pasted product (correct model and variant).
- If the pasted page's retailer/site appears as a genuine same-product Google Shopping candidate, prefer that candidate over other equivalent sellers.
- It must be a real product, sold new, priced at £${MIN_PRODUCT_PRICE_PENCE / 100} or more.
${pickupRules}
- Do NOT mention any shop, retailer, website, or seller in "name" or "summary" (the product's own brand is fine). These are customer-facing and must not name where it is bought.
- "specs" must list up to 5 key specifications that are explicitly stated in the page title/description or the candidate titles (e.g. size, weight, capacity, colour, model, material). Only include specs you are sure are real; if unsure, return an empty list. Never invent values.
- Do not invent any price, URL, retailer, or stock status.
- If none match, return found false.

Return exactly this JSON:
{
  "found": true,
  "candidateIndex": 0,
  "alternativeCandidateIndexes": [1, 2],
  "name": "Clean customer-facing product name",
  "summary": "Short customer-facing reason this is a good same-day item",
  "category": "Short category",
  "packageSize": "s",
  "specs": [{"label": "Weight", "value": "1kg"}],
  "evidence": "One short sentence explaining why this candidate matches."
}`;
}

async function askGeminiToSource(
  page: ProductPageSnapshot,
  candidates: ShoppingCandidate[],
  { requirePhysicalPickup = true }: { requirePhysicalPickup?: boolean } = {},
) {
  const response = await getGeminiClient().models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-3.6-flash",
    contents: buildSourcingPrompt(page, candidates, requirePhysicalPickup),
    config: {
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      temperature: 0.1,
      abortSignal: AbortSignal.timeout(geminiTimeoutMs()),
    },
  });
  const text = response.text?.trim();

  if (!text) {
    throw new Error("Gemini did not return a sourcing decision.");
  }

  return extractJson<GeminiSourceVerdict>(text);
}

function normalizePackageSize(value: unknown): Product["packageSize"] {
  return value === "s" || value === "m" || value === "l" || value === "xl"
    ? value
    : "m";
}

function deliveryFeePence(packageSize: Product["packageSize"]) {
  return { s: 600, m: 700, l: 900, xl: 1200 }[packageSize];
}

type SourcedRetailerCandidate = z.infer<typeof sourcedRetailerCandidateSchema>;

function sourcedCandidateFromShoppingCandidate(
  candidate: ShoppingCandidate,
  productUrl: string,
  evidence?: string,
): SourcedRetailerCandidate {
  return {
    retailerName: candidate.source,
    retailerProductId: slugify(`${candidate.source}-${candidate.title}`),
    productUrl,
    evidence,
    pricePence: candidate.pricePence,
    image: candidate.imageUrl,
    ratingAverage: candidate.ratingAverage,
    ratingCount: candidate.ratingCount,
  };
}

function dedupeSourcedCandidates(candidates: SourcedRetailerCandidate[]) {
  const seen = new Set<string>();

  return candidates.filter((candidate) => {
    const key = `${candidate.retailerName.toLowerCase()}|${candidate.productUrl}`;
    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

export function createSourceProductToken(product: SourcedProductPayload) {
  const payload = Buffer.from(JSON.stringify(product)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySourceProductToken(token: string) {
  const [payload, signature] = token.split(".");

  if (!payload || !signature || !secureEqual(sign(payload), signature)) {
    return null;
  }

  try {
    const product = JSON.parse(Buffer.from(payload, "base64url").toString());
    const parsed = sourcedProductPayloadSchema.safeParse(product);

    if (!parsed.success || Date.parse(parsed.data.expiresAt) <= Date.now()) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}

export function sourceTokenHash(sourceToken?: string) {
  return sourceToken ? hashToken(sourceToken) : undefined;
}

export async function sourceProductFromLink(productLink: string) {
  let submittedUrl: URL;

  try {
    submittedUrl = new URL(productLink);
  } catch {
    throw new Error("Enter a valid product link.");
  }

  if (!["http:", "https:"].includes(submittedUrl.protocol)) {
    throw new Error("Enter a valid product link.");
  }

  const page = await readProductPage(submittedUrl);
  let searchQuery = page.title;

  // Some retailers (e.g. Argos) block automated page reads with a 403, and when
  // the link is only a numeric product id we cannot recover a product name from
  // it. Before giving up, ask Gemini to identify the product via Google Search
  // grounding (Google has the page indexed even though we are blocked). If that
  // still cannot name the product, say so plainly instead of running a useless
  // generic search.
  if (!page.readable && isWeakSourcingQuery(page.title)) {
    const resolvedName = await resolveProductNameFromUrl(submittedUrl.toString());

    if (!resolvedName || isWeakSourcingQuery(resolvedName)) {
      throw new Error(
        "We couldn't read this retailer's page (it blocks automated access) and we couldn't identify the product from the link. Try a link that shows the product name in the address, or the same item from another retailer.",
      );
    }

    searchQuery = resolvedName;
  }

  async function attemptSourcing(query: string) {
    const { candidates, rejections } =
      await searchGoogleShoppingByQueryWithDiagnostics(query);

    if (!candidates.length) {
      return { candidates, rejections, verdict: undefined, candidateOrder: [] };
    }

    const verdict = await askGeminiToSource(page, candidates);
    const candidateOrder = verdict.found
      ? buildCandidateFallbackOrder(
          candidates,
          verdict.candidateIndex,
          verdict.alternativeCandidateIndexes,
        )
      : [];

    return { candidates, rejections, verdict, candidateOrder };
  }

  const firstPass = await attemptSourcing(searchQuery);
  let best = firstPass;

  // If the pasted link is an online-only retailer (e.g. PlayStation Direct),
  // the exact product exists but no walk-in option surfaced in the general
  // results. Re-search biased toward pickup retailers for the same product and
  // let Gemini confirm it is the same item. Disable with
  // SHOP_PICKUP_FALLBACK_SEARCH=false.
  const firstChosen = best.candidateOrder[0];
  if (
    (!firstChosen || !meetsMinimumProductPrice(firstChosen.pricePence)) &&
    process.env.SHOP_PICKUP_FALLBACK_SEARCH !== "false"
  ) {
    const biasedPass = await attemptSourcing(
      buildPickupBiasedQuery(firstPass.verdict?.name || searchQuery),
    );
    const biasedChosen = biasedPass.candidateOrder[0];

    if (biasedChosen && meetsMinimumProductPrice(biasedChosen.pricePence)) {
      best = biasedPass;
    }
  }

  let verdict = best.verdict;
  let candidateOrder = preferSubmittedRetailerCandidate(
    best.candidateOrder,
    best.candidates,
    page,
    submittedUrl,
  );
  let chosen = candidateOrder[0];

  // Maps-verified pickup fallback. Mainstream-retailer heuristics miss
  // specialist shops (e.g. African/Caribbean grocers) that Google Shopping
  // returns but that aren't on the pickup allowlist. When nothing qualified
  // above, ask Gemini for same-product candidates without the store judgement,
  // then confirm walk-in capability with Google Maps (ground truth for a real
  // London branch). Disable with SHOP_MAPS_PICKUP_VERIFICATION=false.
  if (
    (!chosen || !verdict || !meetsMinimumProductPrice(chosen.pricePence)) &&
    firstPass.candidates.length > 0 &&
    process.env.SHOP_MAPS_PICKUP_VERIFICATION !== "false"
  ) {
    const productVerdict = await askGeminiToSource(page, firstPass.candidates, {
      requirePhysicalPickup: false,
    });

    if (productVerdict.found) {
      const sameProductOrder = buildCandidateFallbackOrder(
        firstPass.candidates,
        productVerdict.candidateIndex,
        productVerdict.alternativeCandidateIndexes,
      ).filter(
        (candidate) =>
          meetsMinimumProductPrice(candidate.pricePence) &&
          !isKnownOnlineOnlyRetailer(candidate.source),
      );

      // Verify walk-in capability for the top same-product retailers, keeping
      // only those with a real London branch. Stop once we have a primary.
      const verified: ShoppingCandidate[] = [];
      for (const candidate of sameProductOrder.slice(0, 4)) {
        if (await retailerHasLondonPresence(candidate.source)) {
          verified.push(candidate);
        }
      }

      if (verified[0]) {
        verdict = productVerdict;
        candidateOrder = verified;
        chosen = verified[0];
      }
    }
  }

  if (!chosen || !verdict || !meetsMinimumProductPrice(chosen.pricePence)) {
    // Give the most specific reason we can.
    if (!firstPass.candidates.length) {
      throw new Error(explainShoppingCandidateRejections(firstPass.rejections));
    }

    throw new Error(
      "We found this product, but only from online-only retailers we can't collect from in a store, so we can't source it for same-day pickup yet.",
    );
  }

  const sourcedVerdict = verdict;
  const now = new Date();
  const candidateSources = await Promise.all(
    candidateOrder.map(async (candidate, index) =>
      sourcedCandidateFromShoppingCandidate(
        candidate,
        await resolveDirectRetailerLink(candidate),
        index === 0 ? sourcedVerdict.evidence : undefined,
      ),
    ),
  );
  const [primarySource, ...fallbackSources] =
    dedupeSourcedCandidates(candidateSources);
  const packageSize = normalizePackageSize(verdict.packageSize);
  // Keep customer-facing copy free of any retailer name (the pasted online
  // retailer or the actual pickup store), so the blurb never contradicts the
  // "found via" label or leaks operational sourcing detail.
  const retailerNames = [chosen.source, pastedBrandFromUrl(submittedUrl)];
  const name =
    (stripRetailerMentions(verdict.name || chosen.title, retailerNames) ||
      chosen.title).slice(0, 120);
  const summary =
    stripRetailerMentions(verdict.summary || "", retailerNames) ||
    "Sourced for you for same-day London pickup and delivery.";
  const descriptionBody =
    stripRetailerMentions(verdict.summary || page.description || chosen.title, retailerNames) ||
    name;
  const specs = sanitizeSpecs(verdict.specs);
  const slug = `sourced-${slugify(`${name}-${chosen.source}`)}-${crypto
    .randomBytes(3)
    .toString("hex")}`;

  const payload: SourcedProductPayload = {
    id: slug,
    slug,
    name,
    category: (verdict.category || "Sourced for you").slice(0, 80),
    summary: summary.slice(0, 200),
    description: `${descriptionBody} Send247 arranges pickup and delivery once payment is complete.`,
    image: chosen.imageUrl || page.image || "/icon-512.png",
    ratingAverage: chosen.ratingAverage,
    ratingCount: chosen.ratingCount,
    lastPulledAt: now.toISOString(),
    defaultPricePence: chosen.pricePence,
    deliveryFeePence: deliveryFeePence(packageSize),
    packageSize,
    packageCategoryId: DEFAULT_PACKAGE_CATEGORY_ID,
    specs,
    source: {
      retailerName: primarySource.retailerName,
      retailerProductId: primarySource.retailerProductId,
      productUrl: primarySource.productUrl,
      submittedUrl: submittedUrl.toString(),
      evidence: primarySource.evidence,
    },
    fallbackSources: fallbackSources.slice(0, 4),
    issuedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SOURCE_TOKEN_TTL_MS).toISOString(),
  };

  return {
    product: {
      id: payload.id,
      slug: payload.slug,
      name: payload.name,
      category: payload.category,
      summary: payload.summary,
      description: payload.description,
      image: payload.image,
      ratingAverage: payload.ratingAverage,
      ratingCount: payload.ratingCount,
      lastPulledAt: payload.lastPulledAt,
      defaultPricePence: payload.defaultPricePence,
      specs: payload.specs,
      sourceToken: createSourceProductToken(payload),
      sourceLabel: tidyRetailerName(payload.source.retailerName),
    },
  };
}

type SearchResultVerdict = {
  results?: Array<{
    candidateIndex?: number;
    name?: string;
    category?: string;
    packageSize?: Product["packageSize"];
    summary?: string;
    specs?: Array<{ label?: string; value?: string }>;
  }>;
};

function buildSearchPrompt(query: string, candidates: ShoppingCandidate[]) {
  const listing = candidates
    .map(
      (candidate, index) =>
        `${index}. "${candidate.title}" — ${candidate.source} — £${(candidate.pricePence / 100).toFixed(2)}`,
    )
    .join("\n");

  return `A customer searched the Send247 store for: "${query}".

These are real Google Shopping listings:
${listing}

Return every candidate that is a genuine, new product matching the search, sold by a retailer that operates physical UK stores a courier could realistically walk into to buy it.
- Reject online-only retailers, marketplaces, private sellers, dropshippers, used/refurbished listings, and accessories or unrelated items that don't match the search intent.
- If several listings are the same product, return only the best one for that product.
- Order the most relevant products first, and return at most 12 products.
- Do NOT mention the shop, retailer, or seller in "name" or "summary" (the product's own brand is fine).
- Keep "summary" under 16 words. "specs" lists up to 3 specifications explicitly stated in the listing title; omit anything you are unsure about.

Return exactly this JSON and nothing else:
{"results":[{"candidateIndex":0,"name":"Clean product name","category":"Short category","packageSize":"s","summary":"Short customer-facing line","specs":[{"label":"Weight","value":"1kg"}]}]}
If none match, return {"results":[]}.`;
}

async function askGeminiToSearch(query: string, candidates: ShoppingCandidate[]) {
  let text: string | undefined;
  try {
    const response = await getGeminiClient().models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-3.6-flash",
      contents: buildSearchPrompt(query, candidates),
      config: {
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        temperature: 0.1,
        abortSignal: AbortSignal.timeout(25_000),
      },
    });
    text = response.text?.trim();
  } catch {
    // A slow/failed validation shouldn't crash the search with a raw abort.
    return { results: [] } satisfies SearchResultVerdict;
  }

  if (!text) return { results: [] } satisfies SearchResultVerdict;

  try {
    return extractJson<SearchResultVerdict>(text);
  } catch {
    // A truncated/garbled list shouldn't fail the whole search.
    return { results: [] } satisfies SearchResultVerdict;
  }
}

function buildSearchSourcedProduct(
  candidate: ShoppingCandidate,
  item: NonNullable<SearchResultVerdict["results"]>[number],
  now: Date,
) {
  const retailerNames = [candidate.source];
  const name = (
    stripRetailerMentions(item.name || candidate.title, retailerNames) ||
    candidate.title
  ).slice(0, 120);
  const summary =
    stripRetailerMentions(item.summary || "", retailerNames) ||
    "Sourced for you for same-day London pickup and delivery.";
  const packageSize = normalizePackageSize(item.packageSize);
  const productUrl = candidate.productUrl;
  const slug = `sourced-${slugify(`${name}-${candidate.source}`)}-${crypto
    .randomBytes(3)
    .toString("hex")}`;

  const payload: SourcedProductPayload = {
    id: slug,
    slug,
    name,
    category: (item.category || "Sourced for you").slice(0, 80),
    summary: summary.slice(0, 200),
    description: `${stripRetailerMentions(item.summary || candidate.title, retailerNames) || name} Send247 arranges pickup and delivery once payment is complete.`,
    image: candidate.imageUrl || "/icon-512.png",
    ratingAverage: candidate.ratingAverage,
    ratingCount: candidate.ratingCount,
    lastPulledAt: now.toISOString(),
    defaultPricePence: candidate.pricePence,
    deliveryFeePence: deliveryFeePence(packageSize),
    packageSize,
    packageCategoryId: DEFAULT_PACKAGE_CATEGORY_ID,
    specs: sanitizeSpecs(item.specs),
    source: {
      retailerName: candidate.source,
      retailerProductId: slugify(`${candidate.source}-${candidate.title}`),
      productUrl,
      submittedUrl: productUrl,
    },
    fallbackSources: [],
    issuedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SOURCE_TOKEN_TTL_MS).toISOString(),
  };

  return {
    id: payload.id,
    slug: payload.slug,
    name: payload.name,
    category: payload.category,
    summary: payload.summary,
    description: payload.description,
    image: payload.image,
    ratingAverage: payload.ratingAverage,
    ratingCount: payload.ratingCount,
    lastPulledAt: payload.lastPulledAt,
    defaultPricePence: payload.defaultPricePence,
    specs: payload.specs,
    sourceToken: createSourceProductToken(payload),
    sourceLabel: tidyRetailerName(payload.source.retailerName),
  };
}

// Keyword search across products we do NOT stock: Google Shopping supplies real
// candidate listings for the query, Gemini keeps the genuine, new,
// walk-in-purchasable ones, and each becomes an addable sourced product.
// Physical-branch/opening-hours checks still happen later at quote/checkout.
export async function sourceProductsFromQuery(rawQuery: string) {
  const query = rawQuery.trim().slice(0, 120);
  if (query.length < 2) return { products: [] };

  const { candidates } = await searchGoogleShoppingByQueryWithDiagnostics(query);
  const pickupCandidates = candidates.filter(
    (candidate) =>
      meetsMinimumProductPrice(candidate.pricePence) &&
      !isKnownOnlineOnlyRetailer(candidate.source),
  );

  if (!pickupCandidates.length) return { products: [] };

  const verdict = await askGeminiToSearch(query, pickupCandidates);
  const now = new Date();
  const seen = new Set<string>();
  const products: ReturnType<typeof buildSearchSourcedProduct>[] = [];

  for (const item of verdict.results || []) {
    const candidate =
      typeof item.candidateIndex === "number"
        ? pickupCandidates[item.candidateIndex]
        : undefined;
    if (!candidate || !meetsMinimumProductPrice(candidate.pricePence)) continue;

    const dedupeKey = `${candidate.source.toLowerCase()}|${candidate.title.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    products.push(buildSearchSourcedProduct(candidate, item, now));
    if (products.length >= 12) break;
  }

  return { products };
}

export async function checkSourceProductAvailability(
  sourceToken: string,
  postcode?: string,
) {
  const product = verifySourceProductToken(sourceToken);

  if (!product) {
    return null;
  }

  const primarySource: SourcedRetailerCandidate = {
    retailerName: product.source.retailerName,
    retailerProductId: product.source.retailerProductId,
    productUrl: product.source.productUrl,
    evidence: product.source.evidence,
    pricePence: product.defaultPricePence,
    image: product.image,
    ratingAverage: product.ratingAverage,
    ratingCount: product.ratingCount,
  };
  const pickupSources = dedupeSourcedCandidates([
    primarySource,
    ...(product.fallbackSources || []),
  ]);
  let selectedSource: SourcedRetailerCandidate | undefined =
    pickupSources[0] || primarySource;
  let branch: Awaited<ReturnType<typeof findNearestBranch>> | undefined;

  const enforceStoreHours = process.env.SHOP_STORE_HOURS_CHECK !== "false";

  if (postcode && process.env.SHOP_SKIP_AVAILABILITY_CHECK !== "true") {
    selectedSource = undefined;
    let closedBranch:
      | { source: SourcedRetailerCandidate; branch: RetailerBranch }
      | undefined;

    for (const pickupSource of pickupSources) {
      try {
        const found = await findNearestBranch(pickupSource.retailerName, postcode);

        // A courier has to walk in and buy, so a store that is closed now can't
        // fulfil a same-day order. Prefer an open branch; remember the first
        // closed one only to explain why if nothing is open. openNow is left
        // undefined when Google gives no hours, and we do not block on unknowns.
        if (enforceStoreHours && found.openNow === false) {
          closedBranch ??= { source: pickupSource, branch: found };
          continue;
        }

        branch = found;
        selectedSource = pickupSource;
        break;
      } catch {
        // Keep trying validated same-product retailers until a branch is found.
      }
    }

    if (!selectedSource) {
      if (closedBranch) {
        throw new Error(
          `The nearest ${tidyRetailerName(closedBranch.source.retailerName)} is closed right now (${closedBranch.branch.openState}). Same-day pickup isn't available until it reopens — please order during opening hours.`,
        );
      }

      throw new Error(
        "We could not find a physical pickup branch for this sourced item near your delivery postcode.",
      );
    }
  }

  if (!selectedSource) {
    throw new Error("We could not source this item right now.");
  }

  return {
    product: {
      id: product.id,
      slug: product.slug,
      name: product.name,
      category: product.category,
      summary: product.summary,
      description: product.description,
      image: selectedSource.image || product.image,
      ratingAverage: selectedSource.ratingAverage,
      ratingCount: selectedSource.ratingCount,
      lastPulledAt: product.lastPulledAt,
      defaultPricePence: selectedSource.pricePence,
      packageSize: product.packageSize,
      packageCategoryId: product.packageCategoryId,
      specs: product.specs,
      sourceToken,
      sourceLabel: tidyRetailerName(selectedSource.retailerName),
    },
    availability: {
      inStock: true,
      pricePence: selectedSource.pricePence,
      deliveryFeePence: product.deliveryFeePence,
      totalPence: selectedSource.pricePence + product.deliveryFeePence,
      deliveryPromise: "Delivered in 2 hours" as const,
      checkedAt: new Date().toISOString(),
      expiresAt: product.expiresAt,
      lastPulledAt: product.lastPulledAt,
    },
    privateSource: {
      storeId: slugify(selectedSource.retailerName) || "sourced-link",
      branchId:
        slugify(`${selectedSource.retailerName}-${branch?.postcode || "london"}`) ||
        "sourced-link-london",
      retailerProductId: selectedSource.retailerProductId,
      productUrl: selectedSource.productUrl,
      retailerName: selectedSource.retailerName,
      evidence: selectedSource.evidence,
      branch,
    },
  };
}
