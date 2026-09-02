import { GoogleGenAI } from "@google/genai";

import { resolveLondonAddress } from "../address";
import type { Product } from "../catalog/schema";
import {
  meetsMinimumProductPrice,
  MIN_PRODUCT_PRICE_PENCE,
} from "../product-policy";
import type { AvailabilityResult } from "./types";

export type ShoppingCandidate = {
  title: string;
  source: string;
  pricePence: number;
  productUrl: string;
  imageUrl?: string;
  ratingAverage?: number;
  ratingCount?: number;
  inShop: boolean;
  immersiveToken?: string;
};

type ValidationResult = {
  found: boolean;
  candidateIndex?: number;
  alternativeCandidateIndexes?: number[];
  evidence?: string;
};

const cache = new Map<
  string,
  {
    lastPulledAt: number;
    result: AvailabilityResult;
  }
>();

const DEFAULT_INVENTORY_REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const RESULT_TTL_MS = 2 * 60 * 1000;

// Small in-process TTL cache for idempotent upstream lookups. Cuts repeat
// SerpApi / grounded-Gemini calls from retries and popular links without
// changing any result — entries expire well inside the 30-min sourced-token
// lifetime, so nothing is served staler than the token it feeds.
export function createTtlCache<T>(ttlMs: number) {
  const store = new Map<string, { expiresAt: number; value: T }>();

  return {
    get(key: string): T | undefined {
      const hit = store.get(key);
      if (!hit) return undefined;
      if (Date.now() > hit.expiresAt) {
        store.delete(key);
        return undefined;
      }
      return hit.value;
    },
    // `overrideTtlMs` lets a caller keep low-confidence entries (e.g. a page
    // that read as blocked) for less time than the default.
    set(key: string, value: T, overrideTtlMs?: number) {
      store.set(key, {
        expiresAt: Date.now() + (overrideTtlMs ?? ttlMs),
        value,
      });
    },
  };
}

const SOURCING_LOOKUP_TTL_MS = 10 * 60 * 1000;

// Upstream request timeouts. Defaults suit a datacenter; override (e.g. from a
// high-latency dev connection) with SERPAPI_TIMEOUT_MS / GEMINI_TIMEOUT_MS.
function readTimeoutMs(name: string, fallback: number) {
  const raw = process.env[name];
  if (!raw) return fallback;

  const value = Number(raw);
  return Number.isInteger(value) && value >= 1000 ? value : fallback;
}

function serpapiTimeoutMs() {
  return readTimeoutMs("SERPAPI_TIMEOUT_MS", 10_000);
}

export function geminiTimeoutMs() {
  return readTimeoutMs("GEMINI_TIMEOUT_MS", 20_000);
}

// SerpApi does a live scrape per call and occasionally stalls; retry a timed-out
// request once before giving up. A non-timeout failure (DNS, refused) rethrows
// immediately.
async function serpapiFetch(url: string) {
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetch(url, {
        signal: AbortSignal.timeout(serpapiTimeoutMs()),
        cache: "no-store",
      });
    } catch (error) {
      lastError = error;
      const name = (error as { name?: string } | undefined)?.name;
      if (name !== "TimeoutError" && name !== "AbortError") break;
    }
  }

  throw lastError;
}
const DEFAULT_ONLINE_ONLY_RETAILERS = [
  "amazon",
  "aliexpress",
  "ao.com",
  "appliances direct",
  "back market",
  "box.co.uk",
  "ebay",
  "etsy",
  "laptop outlet",
  "onbuy",
  "qvc",
  "shein",
  "stockx",
  "temu",
  "very",
];
const DEFAULT_PICKUP_CAPABLE_RETAILERS = [
  "apple",
  "argos",
  "boots",
  "currys",
  "decathlon",
  "dyson",
  "ee",
  "fenwick",
  "frasers",
  "game",
  "harrods",
  "hmv",
  "house of fraser",
  "jessops",
  "john lewis",
  "lego",
  "liberty",
  "o2",
  "richer sounds",
  "samsung",
  "selfridges",
  "smyths",
  "three",
  "vodafone",
  "waterstones",
  "wex photo video",
];

let geminiClient: GoogleGenAI | null = null;

export function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required for AI inventory search.");
  }

  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey });
  }

  return geminiClient;
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function extractJson<T>(text: string): T {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    let depth = 0;
    let start = -1;

    for (let index = 0; index < cleaned.length; index += 1) {
      const char = cleaned[index];

      if (char === "{") {
        if (depth === 0) {
          start = index;
        }

        depth += 1;
      }

      if (char === "}") {
        depth -= 1;

        if (depth === 0 && start >= 0) {
          return JSON.parse(cleaned.slice(start, index + 1)) as T;
        }
      }
    }
  }

  throw new Error("Gemini validation result was not valid JSON.");
}

function normalizeHttpsUrl(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function normalizedRetailer(value: string) {
  return value.toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ").trim();
}

function configuredRetailers(envKey: string, defaults: string[]) {
  const configured = process.env[envKey];

  if (!configured) return defaults;

  return configured
    .split(",")
    .map((item) => normalizedRetailer(item))
    .filter(Boolean);
}

function retailerMatches(source: string, retailers: string[]) {
  const retailer = normalizedRetailer(source);

  return retailers.some((item) => retailer.includes(normalizedRetailer(item)));
}

export function isKnownOnlineOnlyRetailer(source: string) {
  return retailerMatches(
    source,
    configuredRetailers(
      "SHOP_ONLINE_ONLY_RETAILER_BLOCKLIST",
      DEFAULT_ONLINE_ONLY_RETAILERS,
    ),
  );
}

export function isKnownInStoreRetailer(source: string) {
  return retailerMatches(
    source,
    configuredRetailers(
      "SHOP_PICKUP_RETAILER_ALLOWLIST",
      DEFAULT_PICKUP_CAPABLE_RETAILERS,
    ),
  );
}

export function isPickupCapableShoppingCandidate(candidate: ShoppingCandidate) {
  if (isKnownOnlineOnlyRetailer(candidate.source)) {
    return false;
  }

  return candidate.inShop || isKnownInStoreRetailer(candidate.source);
}

export function buildCandidateFallbackOrder<T>(
  candidates: T[],
  candidateIndex?: number,
  alternativeCandidateIndexes: unknown[] = [],
) {
  const indexes = [candidateIndex, ...alternativeCandidateIndexes].filter(
    (index): index is number =>
      typeof index === "number" &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < candidates.length,
  );
  const seen = new Set<number>();

  return indexes
    .filter((index) => {
      if (seen.has(index)) return false;
      seen.add(index);
      return true;
    })
    .map((index) => candidates[index]);
}

type SerpApiShoppingResult = {
  title?: string;
  source?: string;
  extracted_price?: number;
  product_link?: string;
  thumbnail?: string;
  rating?: number;
  reviews?: number;
  extensions?: string[];
  second_hand_condition?: string;
  immersive_product_page_token?: string;
};

type SerpApiShoppingResponse = {
  shopping_results?: SerpApiShoppingResult[];
};

type ShoppingCandidateRejectionReason =
  | "missing_listing_data"
  | "refurbished_or_second_hand"
  | "below_minimum_price";

export type ShoppingCandidateRejection = {
  reason: ShoppingCandidateRejectionReason;
  title?: string;
  source?: string;
  pricePence?: number;
  secondHandCondition?: string;
};

function getInventoryRefreshIntervalMs() {
  const configured = process.env.SHOP_INVENTORY_REFRESH_INTERVAL_MS;

  if (!configured) return DEFAULT_INVENTORY_REFRESH_INTERVAL_MS;

  const interval = Number(configured);
  if (!Number.isInteger(interval) || interval < 60_000) {
    throw new Error(
      "SHOP_INVENTORY_REFRESH_INTERVAL_MS must be an integer of at least 60000.",
    );
  }

  return interval;
}

function shoppingCandidateFromResult(item: SerpApiShoppingResult) {
  if (
    typeof item.title !== "string" ||
    typeof item.source !== "string" ||
    typeof item.product_link !== "string" ||
    typeof item.extracted_price !== "number"
  ) {
    return {
      rejection: {
        reason: "missing_listing_data" as const,
        title: item.title,
        source: item.source,
      },
    };
  }

  const pricePence = Math.round(item.extracted_price * 100);

  if (item.second_hand_condition) {
    return {
      rejection: {
        reason: "refurbished_or_second_hand" as const,
        title: item.title,
        source: item.source,
        pricePence,
        secondHandCondition: item.second_hand_condition,
      },
    };
  }

  if (!meetsMinimumProductPrice(pricePence)) {
    return {
      rejection: {
        reason: "below_minimum_price" as const,
        title: item.title,
        source: item.source,
        pricePence,
      },
    };
  }

  return {
    candidate: {
      title: item.title,
      source: item.source,
      pricePence,
      productUrl: item.product_link,
      imageUrl: normalizeHttpsUrl(item.thumbnail),
      ratingAverage:
        typeof item.rating === "number" && item.rating >= 0 && item.rating <= 5
          ? item.rating
          : undefined,
      ratingCount:
        Number.isInteger(item.reviews) && item.reviews! >= 0
          ? item.reviews
          : undefined,
      inShop: Boolean(item.extensions?.some((extension) => /in shop/i.test(extension))),
      immersiveToken: item.immersive_product_page_token,
    } satisfies ShoppingCandidate,
  };
}

export function explainShoppingCandidateRejections(
  rejections: ShoppingCandidateRejection[],
) {
  if (
    rejections.length > 0 &&
    rejections.every((item) => item.reason === "refurbished_or_second_hand")
  ) {
    const condition =
      rejections.find((item) => item.secondHandCondition)?.secondHandCondition ||
      "refurbished or second-hand";

    return `We found Google Shopping results for this product, but they are marked as ${condition}. Send247 can only source new items for now.`;
  }

  if (
    rejections.length > 0 &&
    rejections.every((item) => item.reason === "below_minimum_price")
  ) {
    return `We found Google Shopping results for this product, but none met the current minimum product price of £${(MIN_PRODUCT_PRICE_PENCE / 100).toFixed(2)}.`;
  }

  return "We could not find a matching Google Shopping item.";
}

type UrlProductResolution = {
  found: boolean;
  productName?: string;
};

// A pasted link identifies the same product every time; cache the confident
// answers so retries of a blocked link don't re-run two grounded Gemini calls.
// Misses aren't cached (grounding is flaky and a retry may succeed).
const urlNameCache = createTtlCache<string>(SOURCING_LOOKUP_TTL_MS);

// When a retailer blocks our direct page read (e.g. Argos returns 403) or the
// link carries no product name, ask Gemini to identify the product using Google
// Search grounding. Google has crawled the retailer page even though we cannot
// fetch it, so the model can recover a real product name. Returns a clean name
// to search Google Shopping with, or null when it cannot confidently identify
// the product. Disable with SHOP_GEMINI_URL_RESOLVER=false.
export async function resolveProductNameFromUrl(
  url: string,
  hint?: string,
): Promise<string | null> {
  if (process.env.SHOP_GEMINI_URL_RESOLVER === "false") {
    return null;
  }

  const cacheKey = hint ? `${url}\n${hint}` : url;
  const cached = urlNameCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const prompt = `A Send247 customer pasted this product link, but we could not read the page directly.
URL: ${url}
${hint ? `Weak hint from the link path: "${hint}"` : ""}

Use Google Search to identify the exact retail product sold at that URL: brand, model, and the key spec (size, capacity, colour, or edition). Rely only on what Google shows for that page. Do not guess or invent a product.

Respond with ONLY this JSON and nothing else:
{"found": true, "productName": "Brand Model Key-Spec"}
If you cannot confidently identify the product, respond:
{"found": false}`;

  // Grounded responses are non-deterministic — the model sometimes returns
  // "found: false" for a link it identifies cleanly on the next try — so make a
  // second attempt before giving up.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await getGeminiClient().models.generateContent({
        model: process.env.GEMINI_MODEL || "gemini-3.6-flash",
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          temperature: 0.1,
          maxOutputTokens: 512,
          abortSignal: AbortSignal.timeout(geminiTimeoutMs()),
        },
      });

      const text = response.text?.trim();
      if (text) {
        const parsed = extractJson<UrlProductResolution>(text);
        const name = parsed.found ? parsed.productName?.trim() : undefined;
        if (name && name.length >= 3) {
          const resolved = name.slice(0, 180);
          urlNameCache.set(cacheKey, resolved);
          return resolved;
        }
      }
    } catch {
      // Grounding may be unavailable or the request may fail; try again, then
      // let the caller fall back to its normal "could not identify" handling.
    }
  }

  return null;
}

type ShoppingSearchResult = {
  candidates: ShoppingCandidate[];
  rejections: ShoppingCandidateRejection[];
};

// Same query in the same target location returns the same listings; cache it so
// retries, double-submits and popular links don't each spend a SerpApi search.
const shoppingSearchCache = createTtlCache<ShoppingSearchResult>(
  SOURCING_LOOKUP_TTL_MS,
);

function shoppingSearchCacheKey(query: string) {
  const location = process.env.SHOP_TARGET_LOCATION || "London, United Kingdom";
  return `${location}\n${query.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

// Google Shopping is the real source of candidate listings. Gemini is shown
// these real listings to validate/rank both product match and physical-store
// suitability; SerpAPI's "in shop" extension is treated as a hint only.
export async function searchGoogleShoppingByQueryWithDiagnostics(
  query: string,
): Promise<ShoppingSearchResult> {
  const apiKey = process.env.SERPAPI_API_KEY;

  if (!apiKey) {
    throw new Error("SERPAPI_API_KEY is required for Google Shopping search.");
  }

  const cacheKey = shoppingSearchCacheKey(query);
  const cached = shoppingSearchCache.get(cacheKey);
  if (cached) {
    return {
      candidates: cached.candidates.slice(),
      rejections: cached.rejections.slice(),
    };
  }

  const params = new URLSearchParams({
    engine: "google_shopping",
    q: query,
    location: process.env.SHOP_TARGET_LOCATION || "London, United Kingdom",
    google_domain: "google.co.uk",
    gl: "uk",
    hl: "en",
    api_key: apiKey,
  });

  const response = await serpapiFetch(
    `https://serpapi.com/search.json?${params.toString()}`,
  );

  if (!response.ok) {
    throw new Error("Google Shopping search is temporarily unavailable.");
  }

  const data = (await response.json()) as SerpApiShoppingResponse;
  const results = data.shopping_results || [];
  const candidates: ShoppingCandidate[] = [];
  const rejections: ShoppingCandidateRejection[] = [];

  for (const item of results) {
    const parsed = shoppingCandidateFromResult(item);

    if (parsed.candidate) {
      candidates.push(parsed.candidate);
    } else if (parsed.rejection) {
      rejections.push(parsed.rejection);
    }
  }

  const result: ShoppingSearchResult = {
    candidates: candidates.slice(0, 16),
    rejections,
  };
  shoppingSearchCache.set(cacheKey, result);

  return {
    candidates: result.candidates.slice(),
    rejections: result.rejections.slice(),
  };
}

export async function searchGoogleShoppingByQuery(
  query: string,
): Promise<ShoppingCandidate[]> {
  const { candidates } = await searchGoogleShoppingByQueryWithDiagnostics(query);

  return candidates;
}

async function searchGoogleShopping(product: Product): Promise<ShoppingCandidate[]> {
  return searchGoogleShoppingByQuery(product.name);
}

type SerpApiImmersiveStore = {
  name?: string;
  link?: string;
};

type SerpApiImmersiveResponse = {
  product_results?: {
    stores?: SerpApiImmersiveStore[];
  };
};

// A page_token maps to the same stores list every time, and we always pick the
// store for the same retailer, so the resolved link is stable — cache it so
// repeat sources of a link (and the fallback-selection path) don't re-spend a
// SerpApi call. Only genuine parsed results are cached; a rate-limited or
// errored lookup stays uncached so the next attempt retries.
const directLinkCache = createTtlCache<string>(SOURCING_LOOKUP_TTL_MS);

// Best-effort lookup of a direct retailer link for the candidate Gemini picked.
// The base google_shopping listing only links back to a Google results page,
// so we resolve the real merchant URL from the same real data, not from AI.
export async function resolveDirectRetailerLink(candidate: ShoppingCandidate) {
  const apiKey = process.env.SERPAPI_API_KEY;

  if (!apiKey || !candidate.immersiveToken) {
    return candidate.productUrl;
  }

  const cacheKey = `${candidate.immersiveToken}|${candidate.source.toLowerCase()}`;
  const cached = directLinkCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const params = new URLSearchParams({
      engine: "google_immersive_product",
      page_token: candidate.immersiveToken,
      api_key: apiKey,
    });

    const response = await serpapiFetch(
      `https://serpapi.com/search.json?${params.toString()}`,
    );

    if (!response.ok) {
      return candidate.productUrl;
    }

    const data = (await response.json()) as SerpApiImmersiveResponse;
    const stores = data.product_results?.stores || [];
    const matchingStore =
      stores.find((store) =>
        store.name?.toLowerCase().includes(candidate.source.toLowerCase()),
      ) || stores[0];

    const resolved = normalizeHttpsUrl(matchingStore?.link) || candidate.productUrl;
    directLinkCache.set(cacheKey, resolved);
    return resolved;
  } catch {
    return candidate.productUrl;
  }
}

type SerpApiMapsResult = {
  title?: string;
  address?: string;
  gps_coordinates?: { latitude?: number; longitude?: number };
  type?: string;
  distance?: string;
  open_state?: string;
  hours?: string;
  operating_hours?: Record<string, string>;
};

type SerpApiMapsResponse = {
  local_results?: SerpApiMapsResult[];
};

// Interpret Google Maps' human-readable open_state ("Open ⋅ Closes 6 PM",
// "Closed ⋅ Opens 11 am Sun", "Opens 9 AM") into a tri-state. Returns undefined
// when Google gives no readable state, so callers can fail open rather than
// wrongly block a purchase on missing data.
export function isBranchOpenNow(openState?: string): boolean | undefined {
  if (!openState) return undefined;

  const state = openState.trim().toLowerCase();
  if (state.startsWith("open") || state.startsWith("closing")) return true;
  if (
    state.startsWith("closed") ||
    state.startsWith("opens") ||
    state.startsWith("temporarily closed") ||
    state.startsWith("permanently closed")
  ) {
    return false;
  }

  return undefined;
}

const UK_POSTCODE_PATTERN = /[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i;

function isLikelyRetailerBranch(result: SerpApiMapsResult, retailerName: string) {
  const title = result.title?.toLowerCase() || "";
  const retailer = retailerName.toLowerCase();

  if (!title) return false;
  if (title.includes(retailer)) return true;

  return retailer
    .split(/\s+/)
    .filter((word) => word.length > 2)
    .some((word) => title.includes(word));
}

// Generic e-commerce/grocery words that don't identify a specific shop, so they
// must not, on their own, count as a branch-name match.
const GENERIC_RETAILER_WORDS = new Set([
  "online",
  "store",
  "stores",
  "shop",
  "shops",
  "food",
  "foods",
  "market",
  "supermarket",
  "grocery",
  "groceries",
  "uk",
  "gb",
  "ltd",
  "limited",
  "the",
  "and",
  "mini",
  "direct",
  "international",
  "wholesale",
  "retail",
]);

function distinctiveRetailerTokens(retailerName: string) {
  return retailerName
    .toLowerCase()
    .replace(/\.(co\.uk|com|uk|net)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length >= 4 && !GENERIC_RETAILER_WORDS.has(word));
}

// Strict match for confirming a real physical branch: at least one distinctive
// brand token from the retailer name must appear in the map result's title
// (compared with punctuation/spacing removed, so "Abiglobalfoods" matches
// "Abiglobal Foods"). Prevents accepting an unrelated shop as a false positive.
function isStrictRetailerBranch(result: SerpApiMapsResult, retailerName: string) {
  const normalizedTitle = (result.title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  if (!normalizedTitle) return false;

  const tokens = distinctiveRetailerTokens(retailerName);
  return tokens.some((token) => normalizedTitle.includes(token));
}

// We don't own inventory, so the courier is sent to collect from whichever
// real branch of the winning retailer is nearest the customer — not a
// generic fallback address. Uses the same SerpApi account as the shopping
// search, biased toward the customer's coordinates via `ll`.
// Central London, used to check whether a retailer has any physical London
// branch before we know the customer's exact postcode.
const CENTRAL_LONDON = { lat: 51.5074, lng: -0.1278 };

export type RetailerBranch = {
  name: string;
  street: string;
  city: string;
  state: string;
  country: string;
  postcode: string;
  lat: number;
  lng: number;
  // Live Google Maps opening state for this branch (e.g. "Open ⋅ Closes 6 PM",
  // "Closed ⋅ Opens 11 am Sun"); undefined when Google gives none.
  openState?: string;
  openNow?: boolean;
};

async function queryNearestBranch(
  retailerName: string,
  lat: number,
  lng: number,
  { strict = false }: { strict?: boolean } = {},
): Promise<RetailerBranch | null> {
  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    throw new Error("SERPAPI_API_KEY is required to locate a retailer branch.");
  }

  const params = new URLSearchParams({
    engine: "google_maps",
    q: retailerName,
    ll: `@${lat},${lng},14z`,
    google_domain: "google.co.uk",
    hl: "en",
    gl: "uk",
    api_key: apiKey,
  });

  const response = await serpapiFetch(
    `https://serpapi.com/search.json?${params.toString()}`,
  );

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as SerpApiMapsResponse;
  // Strict presence checks must match the retailer name; lenient lookups (a
  // retailer already known to be walk-in) fall back to the nearest result.
  const nearest = strict
    ? data.local_results?.find((result) =>
        isStrictRetailerBranch(result, retailerName),
      )
    : data.local_results?.find((result) =>
        isLikelyRetailerBranch(result, retailerName),
      ) || data.local_results?.[0];
  const branchLat = nearest?.gps_coordinates?.latitude;
  const branchLng = nearest?.gps_coordinates?.longitude;
  const address = nearest?.address;
  const postcodeMatch = address?.match(UK_POSTCODE_PATTERN);

  if (
    !nearest ||
    !address ||
    typeof branchLat !== "number" ||
    typeof branchLng !== "number" ||
    !postcodeMatch
  ) {
    return null;
  }

  const openState = nearest.open_state || nearest.hours;

  return {
    name: nearest.title || retailerName,
    street: address,
    city: "London",
    state: "Greater London",
    country: "United Kingdom",
    postcode: postcodeMatch[0].toUpperCase(),
    lat: branchLat,
    lng: branchLng,
    openState: openState || undefined,
    openNow: isBranchOpenNow(openState),
  };
}

// Postcode -> coordinates is the same answer for every retailer in one request,
// so callers that look up several branches resolve this once and pass it in.
export async function resolveCustomerCoords(postcode: string) {
  const { lat, lng } = await resolveLondonAddress(postcode, postcode);
  return { lat, lng };
}

export async function findNearestBranch(
  retailerName: string,
  postcode: string,
  customer?: { lat: number; lng: number },
) {
  const coords = customer ?? (await resolveCustomerCoords(postcode));
  const branch = await queryNearestBranch(retailerName, coords.lat, coords.lng);

  if (!branch) {
    throw new Error(`Could not locate a ${retailerName} branch near this postcode.`);
  }

  return branch;
}

// Ground-truth walk-in check: does the retailer operate a physical branch in
// London at all? Used at sourcing time (before we know the customer postcode)
// to accept specialist retailers — e.g. grocers — that aren't on the mainstream
// pickup allowlist but do run real shops, and to reject purely online ones.
export async function retailerHasLondonPresence(
  retailerName: string,
): Promise<RetailerBranch | null> {
  try {
    return await queryNearestBranch(
      retailerName,
      CENTRAL_LONDON.lat,
      CENTRAL_LONDON.lng,
      { strict: true },
    );
  } catch {
    return null;
  }
}

function buildValidationPrompt(product: Product, candidates: ShoppingCandidate[]) {
  const listing = candidates
    .map(
      (candidate, index) =>
        `${index}. "${candidate.title}" — sold by ${candidate.source} — £${(candidate.pricePence / 100).toFixed(2)} (${candidate.inShop ? "Google Shopping includes an in-shop hint" : "no in-shop hint from Google Shopping"})`,
    )
    .join("\n");

  return `You are validating real Google Shopping search results for a London same-day delivery store. These candidates are real, already-fetched listings — you must not invent a product, price, retailer, or URL of your own.

Product to match:
- Name: ${product.name}
- Category: ${product.category}
- Description: ${product.description}

Candidates:
${listing}

Rules:
- Pick the candidate index that is genuinely the same product (correct model and variant), sold new by a legitimate UK retailer.
- Only accept listings priced at £${MIN_PRODUCT_PRICE_PENCE / 100} or more.
- You, not the Google Shopping in-shop hint, must decide whether the retailer is suitable for physical pickup.
- Only accept retailers that operate physical stores where Send247 could realistically send a courier to walk in, pay, and collect the item.
- Reject online-only retailers, marketplaces, private sellers, dropshippers, or retailers without a realistic UK physical-store pickup route.
- Do not pick an accessory, case, replacement part, or an unrelated/incompatible bundle.
- Add alternativeCandidateIndexes only for other candidates that are the same product and also physical-pickup suitable.
- If none of the candidates are a genuine match, set "found" to false and omit "candidateIndex".

Return exactly this JSON shape and nothing else:
{
  "found": true,
  "candidateIndex": 0,
  "alternativeCandidateIndexes": [1, 2],
  "evidence": "One short sentence explaining why this candidate matches."
}`;
}

async function askGeminiToValidate(product: Product, candidates: ShoppingCandidate[]) {
  const gemini = getGeminiClient();

  const response = await gemini.models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-3.6-flash",
    contents: buildValidationPrompt(product, candidates),
    config: {
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      temperature: 0.1,
      abortSignal: AbortSignal.timeout(geminiTimeoutMs()),
    },
  });

  const text = response.text?.trim();

  if (!text) {
    throw new Error("Gemini did not return a validation result.");
  }

  return extractJson<ValidationResult>(text);
}

export async function checkGeminiInventory(
  product: Product,
  postcode?: string,
): Promise<AvailabilityResult> {
  const cacheKey = `${product.slug}:${postcode?.trim().toUpperCase() || "london"}`;
  const cached = cache.get(cacheKey);
  const refreshIntervalMs = getInventoryRefreshIntervalMs();

  if (cached && Date.now() - cached.lastPulledAt < refreshIntervalMs) {
    return cached.result;
  }

  const now = new Date();
  const candidates = await searchGoogleShopping(product);

  if (candidates.length === 0) {
    throw new Error(
      `No pickup-capable Google Shopping listings found for ${product.name}.`,
    );
  }

  const verdict = await askGeminiToValidate(product, candidates);
  const candidateOrder = verdict.found
    ? buildCandidateFallbackOrder(
        candidates,
        verdict.candidateIndex,
        verdict.alternativeCandidateIndexes,
      )
    : [];
  let chosen: ShoppingCandidate | undefined = candidateOrder[0];

  if (!chosen) {
    throw new Error(`No genuine Google Shopping match found for ${product.name}.`);
  }

  // Only look up a real branch once we know where the customer is — a
  // postcode-less availability check (e.g. before delivery details are
  // entered) never reaches delivery pricing, so it doesn't need one.
  let branch: Awaited<ReturnType<typeof findNearestBranch>> | undefined;

  if (postcode && process.env.SHOP_SKIP_AVAILABILITY_CHECK !== "true") {
    chosen = undefined;
    const enforceStoreHours = process.env.SHOP_STORE_HOURS_CHECK !== "false";
    let closedBranch: RetailerBranch | undefined;

    for (const candidate of candidateOrder) {
      try {
        const found = await findNearestBranch(candidate.source, postcode);

        // A closed store can't be walked into for same-day pickup: prefer an
        // open branch, and only fall back to explaining a closed one.
        if (enforceStoreHours && found.openNow === false) {
          closedBranch ??= found;
          continue;
        }

        branch = found;
        chosen = candidate;
        break;
      } catch {
        // Try the next Gemini-validated same-product retailer.
      }
    }

    if (!chosen) {
      if (closedBranch) {
        throw new Error(
          `${product.name} is only available to collect from a store that is closed right now (${closedBranch.openState}). Please order during opening hours.`,
        );
      }

      throw new Error(
        `No physical pickup branch found near this postcode for ${product.name}.`,
      );
    }
  }

  const productUrl = await resolveDirectRetailerLink(chosen);

  const result: AvailabilityResult = {
    productId: product.id,
    inStock: meetsMinimumProductPrice(chosen.pricePence),
    pricePence: chosen.pricePence,
    imageUrl: chosen.imageUrl || product.image,
    deliveryFeePence: product.deliveryFeePence,
    deliveryPromise: "Delivered in 2 hours",
    checkedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + RESULT_TTL_MS).toISOString(),
    lastPulledAt: now.toISOString(),
    privateSource: {
      storeId: slugify(chosen.source) || "google-shopping",
      branchId:
        slugify(`${chosen.source}-${branch?.postcode || "london"}`) ||
        "google-shopping-london",
      retailerProductId: slugify(`${chosen.source}-${product.slug}`),
      productUrl,
      retailerName: chosen.source,
      evidence: verdict.evidence,
      branch,
    },
  };

  cache.set(cacheKey, {
    lastPulledAt: now.getTime(),
    result,
  });

  return result;
}
