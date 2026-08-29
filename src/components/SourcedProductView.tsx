"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import Footer from "@/components/Footer";
import Header from "@/components/Header";
import ProductDetail from "@/components/ProductDetail";
import { getSourcedProduct, type SourcedProduct } from "@/lib/shop/sourced";

type ViewState = "loading" | "found" | "missing";

export default function SourcedProductView({ slug }: { slug: string }) {
  const [product, setProduct] = useState<SourcedProduct | null>(null);
  const [state, setState] = useState<ViewState>("loading");

  useEffect(() => {
    const found = getSourcedProduct(slug);
    setProduct(found);
    setState(found ? "found" : "missing");
  }, [slug]);

  if (state === "found" && product) {
    return (
      <>
        <Header />
        <ProductDetail product={product} sourceProduct={product} />
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <main className="detail-page detail-page-message">
        {state === "loading" ? (
          <p className="detail-message-text">Loading sourced item…</p>
        ) : (
          <div className="detail-message-card">
            <h1>Sourced item unavailable</h1>
            <p>
              This sourced product isn’t saved on this device anymore. Paste the
              product link again on the shop to source it fresh.
            </p>
            <Link href="/#products" className="primary-link">
              Back to shop
            </Link>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
