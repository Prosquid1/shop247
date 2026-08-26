import { NextResponse } from "next/server";

import {
  checkProductAvailability,
  toPublicAvailability,
} from "@/server/shop/availability";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  let result;

  try {
    result = toPublicAvailability(await checkProductAvailability(slug));
  } catch {
    return NextResponse.json(
      { error: "Product availability is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!result) {
    return NextResponse.json(
      { error: "Product not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
