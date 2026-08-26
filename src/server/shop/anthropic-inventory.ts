import Anthropic from "@anthropic-ai/sdk";

import type { Product, ProductSource, Store } from "./catalog/schema";

import type { AvailabilityResult } from "./providers/types";

const CACHE_TTL_MS = 5 * 60 * 1000;
const RESULT_TTL_MS = 2 * 60 * 1000;

const cache = new Map<
  string,
  {
    expiresAt: number;
    result: AvailabilityResult;
  }
>();

type InventoryContext = {
  product: Product;
  source: ProductSource;
  store: Store;
  postcode?: string;
};

type AiInventoryResult = {
  inStock: boolean;
  pricePence: number;
  imageUrl?: string;
  evidence: string;
  branchId?: string;
};

function normalizeImageUrl(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value);

    if (url.protocol !== "https:") {
      return undefined;
    }

    return url.toString();
  } catch {
    return undefined;
  }
}

function normalizePrice(value: unknown, fallback: number) {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }

  return fallback;
}

function extractJson(text: string): AiInventoryResult {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as AiInventoryResult;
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
          return JSON.parse(
            cleaned.slice(start, index + 1),
          ) as AiInventoryResult;
        }
      }
    }
  }

  throw new Error("Anthropic inventory result was not valid JSON.");
}

function getPreferredBranch({
  source,
  store,
}: Pick<InventoryContext, "source" | "store">) {
  return (
    store.branches.find((branch) => source.branchIds.includes(branch.id)) ??
    store.branches.find((branch) => branch.id === source.branchIds[0])
  );
}

function buildPrompt({ product, source, store, postcode }: InventoryContext) {
  const preferredBranch = getPreferredBranch({
    source,
    store,
  });

  return `
Check the CURRENT retail availability of the following exact product from the following exact retailer.

The purpose of this check is same-day courier fulfilment in London.

A courier must be able to physically go to the retailer, pay for or collect the product, and leave with it today.

PRODUCT

Name: ${product.name}
Category: ${product.category}
Description: ${product.description}

RETAILER

Name: ${store.name}

PRODUCT SOURCE

Retailer product ID / SKU:
${source.retailerProductId}

Product URL:
${source.productUrl ?? "Not provided"}

PREFERRED PHYSICAL BRANCH

Branch ID:
${preferredBranch?.id ?? source.branchIds[0] ?? "unknown"}

Branch:
${preferredBranch?.name ?? "Unknown"}

Address:
${preferredBranch?.street ?? ""}
${preferredBranch?.city ?? "London"}
${preferredBranch?.postcode ?? ""}

CUSTOMER DELIVERY POSTCODE

${postcode || "London"}

AVAILABILITY RULES

"inStock" may ONLY be true when there is reasonable current evidence that the exact product can be purchased, collected, or picked up from this retailer today.

Prioritise evidence for the configured branch.

Accept evidence such as:

- In stock
- Available today
- Available for collection today
- Click & Collect today
- Available for pickup
- Available at the configured London branch

Do NOT treat these as proof of stock:

- Product page merely exists
- Available for delivery in several days
- Marketplace seller availability
- Out of stock
- Coming soon
- Pre-order
- Availability unknown
- Product sold by another retailer

If branch-level stock cannot be established but the retailer clearly has same-day London store availability, you may return inStock=true only when there is strong evidence.

If availability is ambiguous, return:

"inStock": false

PRICE

pricePence must be the CURRENT GBP selling price expressed in pence.

Examples:

£19.00 = 1900
£79.00 = 7900
£229.99 = 22999

IMAGE

Return a direct HTTPS product image when one can be reliably identified.

EVIDENCE

Provide one short sentence explaining exactly what evidence was found.

Return ONLY JSON:

{
  "inStock": true,
  "pricePence": 7900,
  "imageUrl": "https://example.com/product.jpg",
  "branchId": "${preferredBranch?.id ?? source.branchIds[0] ?? ""}",
  "evidence": "The retailer currently shows the item available for collection today."
}
`.trim();
}

async function askAnthropicForInventory(context: InventoryContext) {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is required for AI inventory search.");
  }

  const client = new Anthropic({
    apiKey,
  });

  const response = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-20250514",

    max_tokens: 1200,

    tools: [
      {
        type: "web_search_20250305",
        name: "web_search",

        max_uses: 5,

        user_location: {
          type: "approximate",
          city: "London",
          region: "Greater London",
          country: "GB",
          timezone: "Europe/London",
        },
      },
    ],

    messages: [
      {
        role: "user",
        content: buildPrompt(context),
      },
    ],
  });

  const text = response.content
    .filter(
      (
        item,
      ): item is Extract<(typeof response.content)[number], { type: "text" }> =>
        item.type === "text",
    )
    .map((item) => item.text)
    .join("\n")
    .trim();

  if (!text) {
    throw new Error("Anthropic did not return an inventory result.");
  }

  return extractJson(text);
}

export async function checkAnthropicInventory({
  product,
  source,
  store,
  postcode,
}: InventoryContext): Promise<AvailabilityResult> {
  const cacheKey = [
    product.slug,
    store.id,
    source.retailerProductId,
    postcode?.trim().toUpperCase() || "london",
  ].join(":");

  const cached = cache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const aiResult = await askAnthropicForInventory({
    product,
    source,
    store,
    postcode,
  });

  const now = new Date();

  const configuredBranch =
    store.branches.find(
      (branch) =>
        branch.id === aiResult.branchId && source.branchIds.includes(branch.id),
    ) ??
    getPreferredBranch({
      source,
      store,
    });

  if (!configuredBranch) {
    throw new Error(`No valid branch configured for ${store.id}.`);
  }

  const result: AvailabilityResult = {
    productId: product.id,

    inStock: Boolean(aiResult.inStock),

    pricePence: normalizePrice(aiResult.pricePence, product.defaultPricePence),

    imageUrl: normalizeImageUrl(aiResult.imageUrl) || product.image,

    deliveryFeePence: product.deliveryFeePence,

    deliveryPromise: "Delivered in 2 hours",

    checkedAt: now.toISOString(),

    expiresAt: new Date(now.getTime() + RESULT_TTL_MS).toISOString(),

    privateSource: {
      storeId: store.id,

      branchId: configuredBranch.id,

      retailerProductId: source.retailerProductId,

      productUrl: source.productUrl,

      retailerName: store.name,

      evidence: aiResult.evidence,

      branch: {
        name: configuredBranch.name,

        street: configuredBranch.street,

        city: configuredBranch.city,

        state: configuredBranch.state,

        country: configuredBranch.country,

        postcode: configuredBranch.postcode,

        lat: configuredBranch.lat,

        lng: configuredBranch.lng,
      },
    },
  };

  cache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,

    result,
  });

  return result;
}
