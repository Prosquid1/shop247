import { NextResponse } from "next/server";
import { z } from "zod";

import { checkRateLimit, requestIp } from "@/server/shop/rate-limit";
import { sourceProductsFromQuery } from "@/server/shop/source-link";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const searchQuerySchema = z.string().trim().min(2).max(120);

export async function GET(request: Request) {
  const limit = checkRateLimit(`search:${requestIp(request)}`, 20, 60_000);

  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many searches. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const rawQuery = new URL(request.url).searchParams.get("q") || "";
  const parsed = searchQuerySchema.safeParse(rawQuery);

  if (!parsed.success) {
    return NextResponse.json(
      { products: [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await sourceProductsFromQuery(parsed.data);

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const isTimeout =
      (error as { name?: string })?.name === "TimeoutError" ||
      /abort|timed?\s?out|timeout/i.test(message);

    return NextResponse.json(
      {
        error: isTimeout
          ? "Search is taking longer than usual. Please try again."
          : message || "We could not run that search right now.",
      },
      {
        status: isTimeout ? 504 : 502,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
