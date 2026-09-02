import Stripe from "stripe";
import { z } from "zod";
import { NextResponse } from "next/server";

import { resolveLondonAddress } from "@/server/shop/address";
import { checkProductAvailability } from "@/server/shop/availability";
import { calculateDeliveryFee } from "@/server/shop/pricing";
import { checkRateLimit, requestIp } from "@/server/shop/rate-limit";
import { verifyQuoteToken } from "@/server/shop/quote";
import { normalizePostcode } from "@/server/shop/security";
import { sourceTokenHash } from "@/server/shop/source-link";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const checkoutRequestSchema = z.object({
  quoteToken: z.string().min(20),
  // Recorded on the Stripe session + payment intent as evidence the customer
  // agreed to the terms before paying (for chargeback/dispute defence).
  consent: z.object({
    accepted: z.literal(true),
    version: z.string().trim().min(1).max(40),
    text: z.string().trim().min(1).max(1000),
    acceptedAt: z.string().datetime(),
  }),
  customer: z.object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(30),
    email: z.string().trim().email().optional(),
  }),
  delivery: z.object({
    addressLine1: z.string().trim().min(3).max(180),
    postcode: z.string().trim().min(2).max(12),
    selectedAddress: z
      .object({
        id: z.string().trim().min(1).max(120),
        formattedAddress: z.string().trim().min(3).max(240),
        line_1: z.string().trim().max(120).optional(),
        line_2: z.string().trim().max(120).optional(),
        line_3: z.string().trim().max(120).optional(),
        post_town: z.string().trim().max(80).optional(),
        ward: z.string().trim().max(80).optional(),
        district: z.string().trim().max(80).optional(),
        county: z.string().trim().max(80).optional(),
        postcode: z.string().trim().min(2).max(12),
        latitude: z.number(),
        longitude: z.number(),
      })
      .optional(),
    note: z.string().trim().max(300).optional(),
  }),
  items: z
    .array(
      z.object({
        slug: z.string().trim().min(1),
        quantity: z.number().int().positive().max(10),
        sourceToken: z.string().trim().min(20).optional(),
      }),
    )
    .min(1)
    .max(20),
});

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function getSiteUrl() {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

function chunkMetadata(prefix: string, value: unknown) {
  const json = JSON.stringify(value);
  const chunks: Record<string, string> = {};

  for (let index = 0; index < json.length; index += 450) {
    chunks[`${prefix}_${index / 450 + 1}`] = json.slice(index, index + 450);
  }

  return chunks;
}

function createStripeClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;

  return new Stripe(secretKey, {
    apiVersion: "2026-07-29.dahlia",
  });
}

export async function POST(request: Request) {
  const limit = checkRateLimit(`checkout:${requestIp(request)}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many checkout attempts. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      },
    );
  }

  const stripe = createStripeClient();
  if (!stripe) {
    return jsonError("Stripe is not configured for checkout yet.", 503);
  }

  const body = await request.json().catch(() => null);
  const parsed = checkoutRequestSchema.safeParse(body);

  if (!parsed.success) return jsonError("Invalid checkout request", 400);

  const quote = verifyQuoteToken(parsed.data.quoteToken);
  if (!quote) {
    return jsonError(
      "Quote expired. Please confirm stock and price again.",
      409,
    );
  }

  const skipVerification = process.env.SHOP_SKIP_VERIFICATION === "true";
  const deliveryPostcode = normalizePostcode(parsed.data.delivery.postcode);

  if (!skipVerification && deliveryPostcode !== quote.postcode) {
    return jsonError(
      "Delivery postcode changed after the quote was confirmed.",
      409,
    );
  }

  if (!skipVerification) {
    const requestedItems = parsed.data.items.map((item) => ({
      slug: item.slug,
      quantity: item.quantity,
      sourceTokenHash: sourceTokenHash(item.sourceToken),
    }));
    const quoteItems = quote.items.map((item) => ({
      slug: item.slug,
      quantity: item.quantity,
      sourceTokenHash: item.sourceTokenHash,
    }));
    if (JSON.stringify(requestedItems) !== JSON.stringify(quoteItems)) {
      return jsonError("Basket changed after quote confirmation.", 409);
    }
  }

  const selectedAddress = parsed.data.delivery.selectedAddress;
  let resolvedAddress;
  try {
    resolvedAddress = selectedAddress
      ? {
          formattedAddress: selectedAddress.formattedAddress,
          postcode: normalizePostcode(selectedAddress.postcode),
          city: selectedAddress.post_town || selectedAddress.ward || "London",
          state: selectedAddress.district || selectedAddress.county || "London",
          country: "United Kingdom",
          lat: selectedAddress.latitude,
          lng: selectedAddress.longitude,
        }
      : skipVerification
        ? {
            formattedAddress: parsed.data.delivery.addressLine1,
            postcode: deliveryPostcode,
            city: "London",
            state: "Greater London",
            country: "United Kingdom",
            lat: 0,
            lng: 0,
          }
        : await resolveLondonAddress(
            parsed.data.delivery.addressLine1,
            deliveryPostcode,
          );
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Delivery address is invalid.",
      422,
    );
  }

  let availabilityResults: Array<
    Awaited<ReturnType<typeof checkProductAvailability>>
  > = quote.items.map(() => null);

  if (!skipVerification) {
    try {
      availabilityResults = await Promise.all(
        parsed.data.items.map((item) =>
          checkProductAvailability(item.slug, deliveryPostcode, item.sourceToken),
        ),
      );
    } catch {
      return jsonError(
        "Stock and delivery pricing are temporarily unavailable.",
        503,
      );
    }
    if (availabilityResults.some((result) => !result?.availability.inStock)) {
      return jsonError("One or more items are no longer available.", 409);
    }

    const currentPricesMatch = availabilityResults.every((result, index) => {
      const quotedItem = quote.items[index];
      return result!.availability.pricePence === quotedItem.unitPricePence;
    });
    if (!currentPricesMatch) {
      return jsonError(
        "A product price changed. Please wait for the total to refresh.",
        409,
      );
    }

    let currentDeliveryFee;
    try {
      currentDeliveryFee = await calculateDeliveryFee(
        availabilityResults as NonNullable<(typeof availabilityResults)[number]>[],
        parsed.data.items.map((item) => item.slug),
        deliveryPostcode,
        {
          formattedAddress: resolvedAddress.formattedAddress,
          postcode: resolvedAddress.postcode,
          lat: resolvedAddress.lat,
          lng: resolvedAddress.lng,
        },
        parsed.data.items.map((item) => item.quantity),
      );
    } catch {
      return jsonError("Send247 delivery pricing is temporarily unavailable.", 503);
    }
    if (currentDeliveryFee !== quote.deliveryFeePence) {
      return jsonError(
        "The delivery price changed. Please wait for the total to refresh.",
        409,
      );
    }
  }

  const siteUrl = getSiteUrl();
  const checkoutId = `checkout_${Date.now().toString(36)}`;
  const itemMetadata = quote.items.map((item, index) => ({
    ...item,
    source: availabilityResults[index]?.privateSource ?? null,
  }));
  const deliveryMetadata = {
    ...parsed.data.delivery,
    addressLine1: resolvedAddress.formattedAddress,
    postcode: resolvedAddress.postcode,
    lat: resolvedAddress.lat,
    lng: resolvedAddress.lng,
  };
  const consentMetadata = {
    consent_version: parsed.data.consent.version,
    consent_accepted_at: parsed.data.consent.acceptedAt,
    consent_text: parsed.data.consent.text.slice(0, 480),
  };

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    customer_email: parsed.data.customer.email,
    line_items: [
      ...quote.items.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: "gbp",
          unit_amount: item.unitPricePence,
          product_data: {
            name: item.productName,
            metadata: {
              slug: item.slug,
              product_id: item.productId,
            },
          },
        },
      })),
      {
        quantity: 1,
        price_data: {
          currency: "gbp",
          unit_amount: quote.deliveryFeePence,
          product_data: {
            name: "Send247 delivery",
            description: quote.deliveryPromise,
          },
        },
      },
      {
        quantity: 1,
        price_data: {
          currency: "gbp",
          unit_amount: quote.serviceFeePence,
          product_data: {
            name: "Send247 service fee",
            description: "Sourcing and payment handling",
          },
        },
      },
    ],
    metadata: {
      checkout_id: checkoutId,
      quote_id: quote.id,
      delivery_postcode: resolvedAddress.postcode,
      customer_name: parsed.data.customer.name,
      customer_phone: parsed.data.customer.phone,
      product_total_pence: String(quote.productTotalPence),
      delivery_fee_pence: String(quote.deliveryFeePence),
      service_fee_pence: String(quote.serviceFeePence),
      total_pence: String(quote.totalPence),
      ...consentMetadata,
      ...chunkMetadata("items_json", itemMetadata),
      ...chunkMetadata("delivery_json", deliveryMetadata),
    },
    payment_intent_data: {
      metadata: {
        checkout_id: checkoutId,
        quote_id: quote.id,
        delivery_postcode: resolvedAddress.postcode,
        service_fee_pence: String(quote.serviceFeePence),
        total_pence: String(quote.totalPence),
        ...consentMetadata,
      },
    },
    success_url: `${siteUrl}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/?checkout=cancelled`,
  });

  return NextResponse.json(
    { checkoutUrl: session.url },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
