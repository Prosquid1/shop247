import crypto from "node:crypto";

import { z } from "zod";

import { checkProductAvailability } from "./availability";
import { calculateDeliveryFee } from "./pricing";
import { MIN_PRODUCT_PRICE_PENCE } from "./product-policy";
import {
  normalizePostcode,
  requireProductionSecret,
  secureEqual,
} from "./security";
import { sourceTokenHash } from "./source-link";

const QUOTE_TTL_MS = 2 * 60 * 1000;
const DELIVERY_PROMISE = "Delivered in 2 hours" as const;
const MIN_SERVICE_FEE_PENCE = 500;
const SERVICE_FEE_RATE = 0.02;

const quoteItemSchema = z.object({
  slug: z.string().min(1),
  quantity: z.number().int().positive().max(10),
  sourceToken: z.string().min(20).optional(),
});

const quoteAddressSchema = z.object({
  formattedAddress: z.string().trim().min(3).max(240),
  postcode: z.string().trim().min(2).max(12),
  city: z.string().trim().min(1).max(80).optional(),
  state: z.string().trim().max(80).optional(),
  country: z.string().trim().min(1).max(80).optional(),
  lat: z.number(),
  lng: z.number(),
});

export const quoteRequestSchema = z.object({
  items: z
    .array(quoteItemSchema)
    .min(1)
    .max(20)
    .refine(
      (items) => new Set(items.map((item) => item.slug)).size === items.length,
      "Duplicate products are not allowed",
    ),
  postcode: z.string().min(2),
  deliveryAddress: quoteAddressSchema.optional(),
});

export type QuoteRequest = z.infer<typeof quoteRequestSchema>;

export type QuoteSnapshot = {
  id: string;
  postcode: string;
  items: Array<{
    slug: string;
    quantity: number;
    productId: string;
    productName: string;
    unitPricePence: number;
    lineTotalPence: number;
    sourceTokenHash?: string;
  }>;
  productTotalPence: number;
  deliveryFeePence: number;
  serviceFeePence: number;
  totalPence: number;
  deliveryPromise: typeof DELIVERY_PROMISE;
  checkedAt: string;
  expiresAt: string;
};

function getQuoteSecret() {
  return requireProductionSecret(
    "SHOP_QUOTE_SIGNING_SECRET",
    "dev-store-send247-quote-secret",
  );
}

function sign(payload: string) {
  return crypto
    .createHmac("sha256", getQuoteSecret())
    .update(payload)
    .digest("base64url");
}

export function createQuoteToken(quote: QuoteSnapshot) {
  const payload = Buffer.from(JSON.stringify(quote)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyQuoteToken(token: string): QuoteSnapshot | null {
  const [payload, signature] = token.split(".");

  if (!payload || !signature || !secureEqual(sign(payload), signature)) {
    return null;
  }

  try {
    const quote = JSON.parse(Buffer.from(payload, "base64url").toString());
    const parsed = quoteSnapshotSchema.safeParse(quote);

    if (!parsed.success || Date.parse(parsed.data.expiresAt) <= Date.now()) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}

const quoteSnapshotSchema: z.ZodType<QuoteSnapshot> = z.object({
  id: z.string().min(1),
  postcode: z.string().min(2),
  items: z.array(
    z.object({
      slug: z.string().min(1),
      quantity: z.number().int().positive(),
      productId: z.string().min(1),
      productName: z.string().min(1),
      unitPricePence: z.number().int().min(MIN_PRODUCT_PRICE_PENCE),
      lineTotalPence: z.number().int().nonnegative(),
      sourceTokenHash: z.string().optional(),
    }),
  ),
  productTotalPence: z.number().int().nonnegative(),
  deliveryFeePence: z.number().int().nonnegative(),
  serviceFeePence: z.number().int().nonnegative(),
  totalPence: z.number().int().nonnegative(),
  deliveryPromise: z.literal(DELIVERY_PROMISE),
  checkedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});

export function calculateServiceFeePence(itemValuePence: number) {
  return Math.max(
    MIN_SERVICE_FEE_PENCE,
    Math.ceil(itemValuePence * SERVICE_FEE_RATE),
  );
}

export async function createQuote(input: QuoteRequest) {
  const availabilityResults = await Promise.all(
    input.items.map((item) =>
      checkProductAvailability(item.slug, input.postcode, item.sourceToken),
    ),
  );

  if (availabilityResults.some((result) => !result?.availability.inStock)) {
    return null;
  }

  const items = availabilityResults.map((result, index) => {
    const quantity = input.items[index].quantity;

    return {
      slug: input.items[index].slug,
      quantity,
      productId: result!.product.id,
      productName: result!.product.name,
      unitPricePence: result!.availability.pricePence,
      lineTotalPence: result!.availability.pricePence * quantity,
      sourceTokenHash: sourceTokenHash(input.items[index].sourceToken),
    };
  });

  const productTotalPence = items.reduce(
    (total, item) => total + item.lineTotalPence,
    0,
  );
  const deliveryFeePence = await calculateDeliveryFee(
    availabilityResults as NonNullable<(typeof availabilityResults)[number]>[],
    input.items.map((item) => item.slug),
    input.postcode,
    input.deliveryAddress,
    input.items.map((item) => item.quantity),
  );
  const serviceFeePence = calculateServiceFeePence(productTotalPence);
  const checkedAt = new Date();
  const quote: QuoteSnapshot = {
    id: `quote_${checkedAt.getTime().toString(36)}_${crypto
      .randomBytes(4)
      .toString("hex")}`,
    postcode: normalizePostcode(input.postcode),
    items,
    productTotalPence,
    deliveryFeePence,
    serviceFeePence,
    totalPence: productTotalPence + deliveryFeePence + serviceFeePence,
    deliveryPromise: DELIVERY_PROMISE,
    checkedAt: checkedAt.toISOString(),
    expiresAt: new Date(checkedAt.getTime() + QUOTE_TTL_MS).toISOString(),
  };

  return {
    ...quote,
    quoteToken: createQuoteToken(quote),
  };
}
