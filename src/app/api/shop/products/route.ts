import { NextResponse } from "next/server";

import { getActiveProducts, sanitizeProduct } from "@/server/shop/catalog";
import {
  checkProductAvailability,
  toPublicAvailability,
} from "@/server/shop/availability";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  if (process.env.SHOP_AI_INVENTORY_ENABLED === "true") {
    return NextResponse.json(
      { products: getActiveProducts().map((product) => sanitizeProduct(product)) },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const products = await Promise.all(
    getActiveProducts().map(async (product) => {
      const availability = await checkProductAvailability(product.slug);

      return {
        ...sanitizeProduct(product),
        availability: toPublicAvailability(availability)?.availability,
      };
    }),
  );

  return NextResponse.json(
    { products },
    { headers: { "Cache-Control": "no-store" } },
  );
}
