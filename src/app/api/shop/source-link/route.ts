import { NextResponse } from "next/server";
import { z } from "zod";

import { checkRateLimit, requestIp } from "@/server/shop/rate-limit";
import { sourceProductFromLink } from "@/server/shop/source-link";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const sourceLinkRequestSchema = z.object({
  productLink: z.string().trim().url(),
});

export async function POST(request: Request) {
  const limit = checkRateLimit(`source-link:${requestIp(request)}`, 10, 60_000);

  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many sourcing requests. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = sourceLinkRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid product link." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await sourceProductFromLink(parsed.data.productLink);

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "We could not source this product right now.",
      },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }
}
