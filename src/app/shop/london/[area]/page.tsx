import type { Metadata } from "next";
import { notFound } from "next/navigation";

import CollectionPage from "@/components/CollectionPage";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { getActiveProducts, getProductImage } from "@/server/shop/catalog";
import { getLondonArea, londonAreas } from "@/server/shop/seo-data";

export function generateStaticParams() {
  return londonAreas.map((area) => ({ area: area.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ area: string }>;
}): Promise<Metadata> {
  const { area: areaSlug } = await params;
  const area = getLondonArea(areaSlug);
  if (!area) return {};
  return {
    title: `Two-hour product delivery in ${area.name}`,
    description: `${area.description} Live stock and prices are confirmed before payment.`,
    alternates: { canonical: `/shop/london/${area.slug}` },
  };
}

export default async function LondonAreaPage({
  params,
}: {
  params: Promise<{ area: string }>;
}) {
  const { area: areaSlug } = await params;
  const area = getLondonArea(areaSlug);
  if (!area) notFound();
  return (
    <>
      <Header />
      <CollectionPage
        eyebrow={`${area.postcodes} delivery coverage`}
        title={`Selected products delivered in ${area.name}.`}
        description={`${area.description} Availability and the delivery promise are checked for your postcode at checkout.`}
        products={getActiveProducts().map((product) => ({
          ...product,
          image: getProductImage(product),
        }))}
      />
      <Footer />
    </>
  );
}
