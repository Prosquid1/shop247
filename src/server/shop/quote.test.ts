import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createQuoteToken, type QuoteSnapshot, verifyQuoteToken } from "./quote";

const baseQuote: QuoteSnapshot = {
  id: "quote_test",
  postcode: "E14 5AB",
  items: [
    {
      slug: "airpods-pro-2",
      quantity: 1,
      productId: "airpods-pro-2",
      productName: "Apple AirPods Pro 2",
      unitPricePence: 22900,
      lineTotalPence: 22900,
    },
  ],
  productTotalPence: 22900,
  deliveryFeePence: 700,
  totalPence: 23600,
  deliveryPromise: "Delivered in 2 hours",
  checkedAt: "2026-08-23T12:00:00.000Z",
  expiresAt: "2026-08-23T12:02:00.000Z",
};

describe("signed shop quotes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-23T12:01:00.000Z"));
    process.env.SHOP_QUOTE_SIGNING_SECRET = "test-secret-at-least-long-enough";
  });

  afterEach(() => {
    vi.useRealTimers();
    delete process.env.SHOP_QUOTE_SIGNING_SECRET;
  });

  it("accepts an intact unexpired quote", () => {
    const token = createQuoteToken(baseQuote);
    expect(verifyQuoteToken(token)?.id).toBe(baseQuote.id);
  });

  it("rejects a tampered quote", () => {
    const token = createQuoteToken(baseQuote);
    expect(verifyQuoteToken(`${token.slice(0, -1)}x`)).toBeNull();
  });

  it("rejects an expired quote", () => {
    const token = createQuoteToken(baseQuote);
    vi.setSystemTime(new Date("2026-08-23T12:03:00.000Z"));
    expect(verifyQuoteToken(token)).toBeNull();
  });
});
