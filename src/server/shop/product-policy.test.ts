import { describe, expect, it } from "vitest";

import {
  meetsMinimumProductPrice,
  MIN_PRODUCT_PRICE_PENCE,
} from "./product-policy";

describe("shop product policy", () => {
  it("accepts products priced at the configured minimum or more", () => {
    expect(meetsMinimumProductPrice(MIN_PRODUCT_PRICE_PENCE)).toBe(true);
    expect(meetsMinimumProductPrice(47_900)).toBe(true);
    expect(meetsMinimumProductPrice(5_499)).toBe(true);
  });

  it("rejects invalid or negative prices", () => {
    expect(meetsMinimumProductPrice(MIN_PRODUCT_PRICE_PENCE - 1)).toBe(false);
    expect(meetsMinimumProductPrice(1.5)).toBe(false);
  });
});
