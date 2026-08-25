import type { Metadata } from "next";

import Footer from "@/components/Footer";
import Storefront from "@/components/Storefront";
import {
  checkProductAvailability,
  toPublicAvailability,
} from "@/server/shop/availability";
import { getActiveProducts, sanitizeProduct } from "@/server/shop/catalog";

export const metadata: Metadata = {
  title: "Shop London essentials",
  description:
    "Shop curated products available for Send247 delivery across London in 2 hours.",
  alternates: {
    canonical: "/",
  },
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ShopPage() {
  const products = await Promise.all(
    getActiveProducts().map(async (product) => {
      const result = toPublicAvailability(
        await checkProductAvailability(product.slug),
      );

      return {
        ...(result?.product ?? sanitizeProduct(product)),
        availability: result?.availability,
      };
    }),
  );

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Send247 Store",
    itemListElement: products.map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: `/shop/${product.slug}`,
      item: {
        "@type": "Product",
        name: product.name,
        image: product.image,
        description: product.summary,
        offers: {
          "@type": "Offer",
          priceCurrency: "GBP",
          price: ((product.availability?.pricePence || 0) / 100).toFixed(2),
          availability: product.availability?.inStock
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
        },
      },
    })),
  };

  return (
    <>
      <main>
        <Storefront products={products} />
      </main>
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
    </>
  );
}
