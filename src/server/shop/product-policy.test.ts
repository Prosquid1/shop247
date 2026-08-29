import { describe, expect, it } from "vitest";

import {
  meetsMinimumProductPrice,
  MIN_PRODUCT_PRICE_PENCE,
} from "./product-policy";

describe("shop product policy", () => {
  it("accepts products priced at £200 or more", () => {
    expect(meetsMinimumProductPrice(MIN_PRODUCT_PRICE_PENCE)).toBe(true);
    expect(meetsMinimumProductPrice(47_900)).toBe(true);
  });

  it("rejects products priced below £200", () => {
    expect(meetsMinimumProductPrice(MIN_PRODUCT_PRICE_PENCE - 1)).toBe(false);
    expect(meetsMinimumProductPrice(5_499)).toBe(false);
  });
});
