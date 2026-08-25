import type { Metadata } from "next";
import { notFound } from "next/navigation";

import CollectionPage from "@/components/CollectionPage";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { getActiveProducts, getProductImage } from "@/server/shop/catalog";
import { toCategorySlug } from "@/server/shop/seo-data";

function categoryProducts(slug: string) {
  return getActiveProducts().filter(
    (product) => toCategorySlug(product.category) === slug,
  );
}

export function generateStaticParams() {
  return Array.from(
    new Set(
      getActiveProducts().map((product) => toCategorySlug(product.category)),
    ),
  ).map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category: categorySlug } = await params;
  const products = categoryProducts(categorySlug);
  if (!products.length) return {};
  const category = products[0].category;
  return {
    title: `${category} delivered across London in two hours`,
    description: `Shop selected ${category.toLowerCase()} products with live stock checks and fast Send247 delivery across London.`,
    alternates: { canonical: `/shop/category/${categorySlug}` },
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category: categorySlug } = await params;
  const products = categoryProducts(categorySlug);
  if (!products.length) notFound();
  const category = products[0].category;
  return (
    <>
      <Header />
      <CollectionPage
        eyebrow="Curated London storefront"
        title={`${category}, delivered when you need it.`}
        description={`Selected ${category.toLowerCase()} products with stock and current prices confirmed before payment, then delivered by Send247.`}
        products={products.map((product) => ({
          ...product,
          image: getProductImage(product),
        }))}
      />
      <Footer />
    </>
  );
}
