"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatPounds } from "@/lib/shop/money";
import type { SourcedProduct } from "@/lib/shop/sourced";

type ProductDetailProps = {
  product: {
    slug: string;
    name: string;
    category: string;
    summary: string;
    description: string;
    image: string;
    ratingAverage?: number;
    ratingCount?: number;
    lastPulledAt?: string;
    defaultPricePence: number;
    specs?: { label: string; value: string }[];
  };
  availability?: {
    inStock: boolean;
    pricePence: number;
    deliveryFeePence: number;
    totalPence: number;
    deliveryPromise: "Delivered in 2 hours";
  };
  // Present when this is a link-sourced product. The full snapshot must be
  // stored in the basket (not just a quantity) so the storefront can restore
  // and price it, since it is not in the catalog.
  sourceProduct?: SourcedProduct;
};

type StoredBasketEntry =
  | number
  | {
      quantity?: number;
      product?: unknown;
    };

function formatRatingCount(count: number) {
  if (count >= 1000) {
    const compact = count / 1000;
    const formatted =
      Number.isInteger(compact) ? compact.toFixed(0) : compact.toFixed(1);
    return `${formatted}k`;
  }

  return count.toString();
}

export default function ProductDetail({
  product,
  availability,
  sourceProduct,
}: ProductDetailProps) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(1);

  function addFromDetail() {
    const savedBasket = window.localStorage.getItem("send247-store-basket");
    let basketQuantities: Record<string, StoredBasketEntry> = {};

    try {
      basketQuantities = savedBasket
        ? (JSON.parse(savedBasket) as Record<string, StoredBasketEntry>)
        : {};
    } catch {
      basketQuantities = {};
    }

    const currentEntry = basketQuantities[product.slug];
    const currentQuantity =
      typeof currentEntry === "number"
        ? currentEntry
        : Number(currentEntry?.quantity);

    const nextQuantity = Math.min(
      10,
      Math.max(0, Number.isFinite(currentQuantity) ? currentQuantity : 0) +
        quantity,
    );

    if (sourceProduct) {
      // Sourced items are not in the catalog, so persist the full snapshot and
      // ask the storefront to open the basket on arrival.
      basketQuantities[product.slug] = {
        quantity: nextQuantity,
        product: sourceProduct,
      };
      window.localStorage.setItem(
        "send247-store-basket",
        JSON.stringify(basketQuantities),
      );
      window.localStorage.setItem("send247-store-open-basket", "1");
      window.localStorage.removeItem("send247-store-pending-product");
      window.localStorage.removeItem("send247-store-pending-quantity");
      router.push("/#products");
      return;
    }

    basketQuantities[product.slug] = nextQuantity;

    window.localStorage.setItem(
      "send247-store-basket",
      JSON.stringify(basketQuantities),
    );
    window.localStorage.setItem("send247-store-pending-product", product.slug);
    window.localStorage.setItem("send247-store-pending-quantity", "0");
    router.push("/#products");
  }

  return (
    <main className="detail-page">
      <Link href="/" className="back-link">
        <ArrowLeft size={18} />
        Back to shop
      </Link>
      <section className="detail-hero">
        <div className="detail-gallery">
          <div className="detail-image">
            <Image
              src={product.image}
              alt={product.name}
              fill
              priority
              sizes="(max-width: 900px) 100vw, 50vw"
            />
          </div>
          <div className="detail-thumbnails" aria-label="Product gallery">
            {Array.from({ length: 4 }).map((_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`${product.name} image ${index + 1}`}
                className={index === 0 ? "active" : ""}
              >
                <Image src={product.image} alt="" fill sizes="84px" />
              </button>
            ))}
          </div>
        </div>
        <div className="detail-copy">
          <p className="detail-breadcrumb">
            Electronics / {product.category} / {product.name}
          </p>
          <h1>{product.name}</h1>
          <p>{product.description}</p>
          {product.specs && product.specs.length > 0 ? (
            <dl className="detail-specs">
              {product.specs.map((spec) => (
                <div key={`${spec.label}-${spec.value}`}>
                  <dt>{spec.label}</dt>
                  <dd>{spec.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="detail-price">
            <strong>
              {formatPounds(
                availability?.pricePence || product.defaultPricePence,
              )}
            </strong>
            <span>{availability?.deliveryPromise || "Delivered in 2 hours"}</span>
          </div>
          {typeof product.ratingAverage === "number" &&
          typeof product.ratingCount === "number" &&
          product.ratingCount > 0 ? (
            <div
              className="rating-row detail-rating-row"
              aria-label={`${product.ratingAverage.toFixed(1)} out of 5 stars from ${product.ratingCount} reviews`}
            >
              <span aria-hidden="true">
                {Array.from({ length: 5 }).map((_, starIndex) => (
                  <Star
                    key={starIndex}
                    size={15}
                    fill={
                      starIndex < Math.round(product.ratingAverage!)
                        ? "currentColor"
                        : "none"
                    }
                  />
                ))}
              </span>
              <small>
                {product.ratingAverage.toFixed(1)} (
                {formatRatingCount(product.ratingCount)} reviews)
              </small>
            </div>
          ) : null}
          <div className="detail-quantity-row">
            <span>Quantity</span>
            <div className="quantity-control">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() =>
                  setQuantity((current) => Math.max(1, current - 1))
                }
              >
                <Minus size={15} />
              </button>
              <span>{quantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() =>
                  setQuantity((current) => Math.min(10, current + 1))
                }
              >
                <Plus size={15} />
              </button>
            </div>
          </div>
          <div className="promise-list">
            <span className={availability?.inStock ? "is-success" : "is-warning"}>
              <CheckCircle2 size={18} />
              {availability?.inStock
                ? "In stock"
                : "Live stock check before payment"}
            </span>
            <span>
              <Clock3 size={18} />
              Goods and delivery priced together
            </span>
            <span>
              <ShieldCheck size={18} />
              Stock checked before payment
            </span>
          </div>
          <div className="detail-actions">
            <button
              type="button"
              className="primary-link detail-add-button"
              onClick={addFromDetail}
            >
              Buy Now
            </button>
            <button
              type="button"
              className="detail-secondary-button"
              onClick={addFromDetail}
            >
              <ShoppingBag size={18} />
              Add to Cart
            </button>
          </div>
          <div className="detail-delivery-info">
            <span>
              <Truck size={18} />
              <strong>Fast Delivery</strong>
              Delivered in 2 hours across eligible London postcodes.
            </span>
            <span>
              <RotateCcw size={18} />
              <strong>Return Delivery</strong>
              Clear returns guidance before you pay.
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}
