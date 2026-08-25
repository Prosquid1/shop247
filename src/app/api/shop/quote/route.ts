import { NextResponse } from "next/server";

import { createQuote, quoteRequestSchema } from "@/server/shop/quote";
import { checkRateLimit, requestIp } from "@/server/shop/rate-limit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request) {
  const limit = checkRateLimit(`quote:${requestIp(request)}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many quote requests. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limit.retryAfterSeconds),
        },
      },
    );
  }
  const body = await request.json().catch(() => null);
  const parsed = quoteRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid quote request" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  let quote;
  try {
    quote = await createQuote(parsed.data);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Stock and delivery pricing are temporarily unavailable.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!quote) {
    return NextResponse.json(
      { error: "One or more items are no longer available" },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(quote, {
    headers: { "Cache-Control": "no-store" },
  });
}
