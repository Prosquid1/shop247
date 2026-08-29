import type { Metadata } from "next";

import Footer from "@/components/Footer";
import Storefront from "@/components/Storefront";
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

export default function ShopPage() {
  const products = getActiveProducts().map((product) => sanitizeProduct(product));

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
          price: (product.defaultPricePence / 100).toFixed(2),
          availability: "https://schema.org/InStock",
        },
        ...(typeof product.ratingAverage === "number" &&
        typeof product.ratingCount === "number" &&
        product.ratingCount > 0
          ? {
              aggregateRating: {
                "@type": "AggregateRating",
                ratingValue: product.ratingAverage.toFixed(1),
                reviewCount: product.ratingCount,
              },
            }
          : {}),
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
