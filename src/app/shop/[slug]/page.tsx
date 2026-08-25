import type { Metadata } from "next";
import { notFound } from "next/navigation";

import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductDetail from "@/components/ProductDetail";
import {
  checkProductAvailability,
  toPublicAvailability,
} from "@/server/shop/availability";
import { getProductBySlug, getProductImage } from "@/server/shop/catalog";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = getProductBySlug(slug);

  if (!product) {
    return {};
  }

  const productImage = getProductImage(product);

  return {
    title: product.name,
    description: product.summary,
    alternates: {
      canonical: `/shop/${product.slug}`,
    },
    openGraph: {
      title: `${product.name} | Send247 Store`,
      description: product.summary,
      images: [productImage],
      type: "website",
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = toPublicAvailability(await checkProductAvailability(slug));

  if (!result) {
    notFound();
  }

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: result.product.name,
    image: result.product.image,
    description: result.product.description,
    offers: {
      "@type": "Offer",
      priceCurrency: "GBP",
      price: (result.availability.pricePence / 100).toFixed(2),
      availability: result.availability.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    },
  };

  return (
    <>
      <Header />
      <ProductDetail
        product={result.product}
        availability={result.availability}
      />
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
    </>
  );
}
