import type { Metadata } from "next";
import Link from "next/link";

import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { londonAreas } from "@/server/shop/seo-data";

export const metadata: Metadata = {
  title: "Two-hour product delivery across London",
  description:
    "Explore Send247 Store delivery coverage for selected products across London.",
  alternates: { canonical: "/shop/london" },
};

export default function LondonCoveragePage() {
  return (
    <>
      <Header />
      <main className="collection-page">
        <section className="collection-hero">
          <p className="eyebrow">London coverage</p>
          <h1>Things you need now, delivered across London.</h1>
          <p>
            Enter your delivery postcode at checkout. We confirm product
            availability and show the goods plus delivery total before payment.
          </p>
        </section>
        <section className="area-grid" aria-label="London delivery areas">
          {londonAreas.map((area) => (
            <Link href={`/shop/london/${area.slug}`} key={area.slug}>
              <span>{area.postcodes}</span>
              <h2>{area.name}</h2>
              <p>{area.description}</p>
            </Link>
          ))}
        </section>
      </main>
      <Footer />
    </>
  );
}
