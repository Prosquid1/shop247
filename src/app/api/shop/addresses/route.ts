import { NextResponse } from "next/server";
import { z } from "zod";

import { checkRateLimit, requestIp } from "@/server/shop/rate-limit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const addressQuerySchema = z.object({
  search: z.string().trim().min(2).max(12),
});

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: Request) {
  const limit = checkRateLimit(`addresses:${requestIp(request)}`, 40, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many address lookups. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      },
    );
  }

  const url = new URL(request.url);
  const parsed = addressQuerySchema.safeParse({
    search: url.searchParams.get("search") || "",
  });

  if (!parsed.success) {
    return jsonError("Enter a valid postcode to search addresses.", 400);
  }

  const botApiUrl = process.env.SEND247_BOT_API_URL;
  if (!botApiUrl) {
    return jsonError("Send247 address lookup is not configured.", 503);
  }

  const search = parsed.data.search.replace(/\s+/g, "");
  let response;
  try {
    response = await fetch(
      `${botApiUrl.replace(/\/$/, "")}/utils/search-postcode?search=${encodeURIComponent(search)}`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch {
    return jsonError("Unable to find addresses for this postcode.", 503);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data?.data)) {
    return jsonError("Unable to find addresses for this postcode.", 503);
  }

  return NextResponse.json(
    { data: data.data },
    { headers: { "Cache-Control": "no-store" } },
  );
}
