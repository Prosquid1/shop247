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
  Truck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatPounds } from "@/lib/shop/money";

type ProductDetailProps = {
  product: {
    slug: string;
    name: string;
    category: string;
    summary: string;
    description: string;
    image: string;
    defaultPricePence: number;
  };
  availability?: {
    inStock: boolean;
    pricePence: number;
    deliveryFeePence: number;
    totalPence: number;
    deliveryPromise: "Delivered in 2 hours";
  };
};

export default function ProductDetail({
  product,
  availability,
}: ProductDetailProps) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(1);

  function addFromDetail() {
    const savedBasket = window.localStorage.getItem("send247-store-basket");
    let basketQuantities: Record<string, number> = {};

    try {
      basketQuantities = savedBasket
        ? (JSON.parse(savedBasket) as Record<string, number>)
        : {};
    } catch {
      basketQuantities = {};
    }

    basketQuantities[product.slug] = Math.min(
      10,
      Math.max(0, basketQuantities[product.slug] || 0) + quantity,
    );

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
          <div className="detail-price">
            <strong>
              {formatPounds(
                availability?.pricePence || product.defaultPricePence,
              )}
            </strong>
            <span>{availability?.deliveryPromise || "Delivered in 2 hours"}</span>
          </div>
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
            <span>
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
