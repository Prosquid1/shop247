import { NextResponse } from "next/server";
import { z } from "zod";

import {
  checkProductAvailability,
  toPublicAvailability,
} from "@/server/shop/availability";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const availabilityRequestSchema = z.object({
  slug: z.string().min(1),
  postcode: z.string().min(2).optional(),
  sourceToken: z.string().min(20).optional(),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = availabilityRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid availability request",
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  let result;
  try {
    result = toPublicAvailability(
      await checkProductAvailability(
        parsed.data.slug,
        parsed.data.postcode,
        parsed.data.sourceToken,
      ),
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Product availability is temporarily unavailable.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!result) {
    return NextResponse.json(
      {
        error: "Product not found",
      },
      {
        status: 404,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  return NextResponse.json(result, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
