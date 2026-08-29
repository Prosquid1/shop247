import { describe, expect, it } from "vitest";

import { getActiveProducts, getProductBySlug } from ".";
import { MIN_PRODUCT_PRICE_PENCE } from "../product-policy";

describe("shop catalogue eligibility", () => {
  it("exposes at least 30 products without anything below the configured minimum", () => {
    const products = getActiveProducts();

    expect(products.length).toBeGreaterThanOrEqual(30);
    expect(
      products.every(
        (product) => product.defaultPricePence >= MIN_PRODUCT_PRICE_PENCE,
      ),
    ).toBe(true);
    expect(getProductBySlug("sony-wh-1000xm6-black")).toBeDefined();
    expect(getProductBySlug("lego-bouquet")).toBeUndefined();
  });

  it("uses real retailer product pages and image assets", () => {
    const products = getActiveProducts();

    expect(
      products.every((product) =>
        product.sources.some(
          (source) =>
            source.enabled &&
            source.productUrl.startsWith("https://www.argos.co.uk/product/") &&
            source.imageUrl.startsWith("https://media.4rgos.it/s/Argos/"),
        ),
      ),
    ).toBe(true);
  });

  it("keeps ratings source-backed instead of falling back to fake defaults", () => {
    const products = getActiveProducts();
    const ratedProducts = products.filter(
      (product) =>
        typeof product.ratingAverage === "number" &&
        typeof product.ratingCount === "number",
    );

    expect(ratedProducts.length).toBeGreaterThanOrEqual(10);
    expect(
      ratedProducts.every(
        (product) =>
          product.ratingAverage! >= 0 &&
          product.ratingAverage! <= 5 &&
          product.ratingCount! > 0 &&
          Boolean(product.lastPulledAt),
      ),
    ).toBe(true);
  });
});
