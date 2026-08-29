import type { Metadata } from "next";
import { notFound } from "next/navigation";

import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductDetail from "@/components/ProductDetail";
import {
  getProductBySlug,
  getProductImage,
  sanitizeProduct,
} from "@/server/shop/catalog";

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
  const product = getProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const publicProduct = sanitizeProduct(product);

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: publicProduct.name,
    image: publicProduct.image,
    description: publicProduct.description,
    offers: {
      "@type": "Offer",
      priceCurrency: "GBP",
      price: (publicProduct.defaultPricePence / 100).toFixed(2),
      availability: "https://schema.org/InStock",
    },
    ...(typeof publicProduct.ratingAverage === "number" &&
    typeof publicProduct.ratingCount === "number" &&
    publicProduct.ratingCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: publicProduct.ratingAverage.toFixed(1),
            reviewCount: publicProduct.ratingCount,
          },
        }
      : {}),
  };

  return (
    <>
      <Header />
      <ProductDetail
        product={publicProduct}
      />
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
    </>
  );
}
