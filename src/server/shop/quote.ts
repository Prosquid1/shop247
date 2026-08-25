import crypto from "node:crypto";

import { z } from "zod";

import { checkProductAvailability } from "./availability";
import { calculateDeliveryFee } from "./pricing";
import {
  normalizePostcode,
  requireProductionSecret,
  secureEqual,
} from "./security";

const QUOTE_TTL_MS = 2 * 60 * 1000;
const DELIVERY_PROMISE = "Delivered in 2 hours" as const;

const quoteItemSchema = z.object({
  slug: z.string().min(1),
  quantity: z.number().int().positive().max(10),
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
  }>;
  productTotalPence: number;
  deliveryFeePence: number;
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
      unitPricePence: z.number().int().nonnegative(),
      lineTotalPence: z.number().int().nonnegative(),
    }),
  ),
  productTotalPence: z.number().int().nonnegative(),
  deliveryFeePence: z.number().int().nonnegative(),
  totalPence: z.number().int().nonnegative(),
  deliveryPromise: z.literal(DELIVERY_PROMISE),
  checkedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});

export async function createQuote(input: QuoteRequest) {
  const availabilityResults = await Promise.all(
    input.items.map((item) => checkProductAvailability(item.slug, input.postcode)),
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
  );
  const checkedAt = new Date();
  const quote: QuoteSnapshot = {
    id: `quote_${checkedAt.getTime().toString(36)}_${crypto
      .randomBytes(4)
      .toString("hex")}`,
    postcode: normalizePostcode(input.postcode),
    items,
    productTotalPence,
    deliveryFeePence,
    totalPence: productTotalPence + deliveryFeePence,
    deliveryPromise: DELIVERY_PROMISE,
    checkedAt: checkedAt.toISOString(),
    expiresAt: new Date(checkedAt.getTime() + QUOTE_TTL_MS).toISOString(),
  };

  return {
    ...quote,
    quoteToken: createQuoteToken(quote),
  };
}
