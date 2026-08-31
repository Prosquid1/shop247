"use client";

import Image from "next/image";
import Link from "next/link";
import { ChevronDown, Search, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";

import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { formatPounds } from "@/lib/shop/money";
import {
  addSourcedProductToBasket,
  rememberSourcedProduct,
  type SourcedProduct,
} from "@/lib/shop/sourced";

type LoadState = "idle" | "loading" | "done" | "error";

// Cache results per query for the session so returning from a product detail
// page restores them instantly instead of re-running a slow, paid search.
const CACHE_PREFIX = "send247-search:";
const CACHE_TTL_MS = 20 * 60 * 1000;

function readSearchCache(query: string): SourcedProduct[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + query.toLowerCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; products?: SourcedProduct[] };
    if (!parsed?.products || Date.now() - (parsed.at || 0) > CACHE_TTL_MS) {
      return null;
    }
    return parsed.products;
  } catch {
    return null;
  }
}

function writeSearchCache(query: string, products: SourcedProduct[]) {
  try {
    sessionStorage.setItem(
      CACHE_PREFIX + query.toLowerCase(),
      JSON.stringify({ at: Date.now(), products }),
    );
  } catch {
    // Ignore storage failures.
  }
}

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<SourcedProduct[]>([]);
  const [state, setState] = useState<LoadState>("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q =
      new URLSearchParams(window.location.search).get("q")?.trim() || "";
    setQuery(q);

    if (q.length < 2) {
      setProducts([]);
      setState("done");
      return;
    }

    const cached = readSearchCache(q);
    if (cached) {
      cached.forEach((product) => rememberSourcedProduct(product));
      setProducts(cached);
      setState("done");
      return;
    }

    let active = true;
    setState("loading");
    setError(null);

    fetch(`/api/shop/search?q=${encodeURIComponent(q)}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        if (!active) return;

        if (data?.error) {
          setError(data.error);
          setState("error");
          return;
        }

        const found = (data?.products || []) as SourcedProduct[];
        found.forEach((product) => rememberSourcedProduct(product));
        setProducts(found);
        writeSearchCache(q, found);
        setState("done");
      })
      .catch(() => {
        if (!active) return;
        setError("We couldn't run that search right now. Please try again.");
        setState("error");
      });

    return () => {
      active = false;
    };
  }, []);

  function addToBasket(product: SourcedProduct) {
    addSourcedProductToBasket(product);
    window.location.assign("/#products");
  }

  return (
    <>
      <Header
        actions={
          <form className="nav-search" action="/shop/search">
            <span className="sr-only">Search products</span>
            <input name="q" defaultValue={query} placeholder="Search Product" />
            <Search size={18} />
          </form>
        }
      />

      <main className="shop-shell">
        <section className="shop-page-heading">
          <div>
            <h1>Search</h1>
            <p>
              {query
                ? `Results for “${query}” — including items we can source for you.`
                : "Search for any product and we’ll find where to buy it."}
            </p>
          </div>
          <nav aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <ChevronDown size={14} />
            <span>Search</span>
          </nav>
        </section>

        <section className="shop-listing-section">
          {state === "loading" ? (
            <div className="shop-empty-state">
              <Search size={28} />
              <h3>Searching…</h3>
              <p>Checking Google Shopping and finding walk-in stores.</p>
            </div>
          ) : state === "error" ? (
            <div className="shop-empty-state">
              <Search size={28} />
              <h3>Search unavailable</h3>
              <p>{error}</p>
            </div>
          ) : products.length === 0 ? (
            <div className="shop-empty-state">
              <Search size={28} />
              <h3>No results found</h3>
              <p>
                {query
                  ? "We couldn't find a walk-in store selling this. Try a different search or paste a product link on the shop."
                  : "Type at least two characters to search."}
              </p>
              <Link href="/#products" className="primary-link">
                Back to shop
              </Link>
            </div>
          ) : (
            <>
              <div className="shop-filter-row">
                <p>
                  Showing {products.length} sourced result
                  {products.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="product-grid">
                {products.map((product) => (
                  <article key={product.slug} className="product-card">
                    <div className="product-image-wrap">
                      <Link
                        href={`/shop/sourced/${product.slug}`}
                        className="product-image"
                      >
                        <Image
                          src={product.image}
                          alt={product.name}
                          fill
                          sizes="(max-width: 800px) 100vw, 25vw"
                        />
                      </Link>
                    </div>
                    <div className="product-card-body">
                      <div className="product-title-row">
                        <h3>
                          <Link href={`/shop/sourced/${product.slug}`}>
                            {product.name}
                          </Link>
                        </h3>
                        <strong>{formatPounds(product.defaultPricePence)}</strong>
                      </div>
                      <p>{product.summary}</p>
                      <div className="product-card-footer">
                        <span className="stock-pill is-warning">
                          Live check
                        </span>
                        <button
                          type="button"
                          onClick={() => addToBasket(product)}
                        >
                          <ShoppingBag size={16} />
                          Add
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
