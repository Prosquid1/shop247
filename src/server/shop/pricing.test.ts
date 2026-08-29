import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { calculateDeliveryFee } from "./pricing";

type PricingAvailability = Parameters<typeof calculateDeliveryFee>[0][number];

const branch = {
  name: "Argos Canary Wharf",
  street: "Unit 6, Canary Wharf",
  city: "London",
  state: "Greater London",
  country: "United Kingdom",
  postcode: "E14 5AB",
  lat: 51.5054,
  lng: -0.0235,
};

function availability(productId: string): PricingAvailability {
  return {
    product: {
      id: productId,
      slug: productId,
      name: productId,
      category: "Premium Audio",
      summary: productId,
      description: productId,
      image: "https://media.4rgos.it/s/Argos/7616497_R_SET?$Main768$=&h=720&w=720",
      ratingAverage: undefined,
      ratingCount: undefined,
      lastPulledAt: undefined,
      defaultPricePence: 34999,
      packageSize: "m",
      packageCategoryId: "7e100416-a6c1-4df4-a63e-7731afa78b94",
    },
    availability: {
      inStock: true,
      pricePence: 34999,
      deliveryFeePence: 0,
      totalPence: 34999,
      deliveryPromise: "Delivered in 2 hours",
      checkedAt: "2026-08-26T12:00:00.000Z",
      expiresAt: "2026-08-26T12:02:00.000Z",
      lastPulledAt: "2026-08-26T12:00:00.000Z",
    },
    privateSource: {
      storeId: "argos",
      branchId: "canary-wharf",
      retailerProductId: productId,
      branch,
    },
  };
}

describe("delivery pricing", () => {
  beforeEach(() => {
    process.env.SEND247_BOT_API_URL = "https://send247.test";
    process.env.SHOP_ADDITIONAL_ITEM_DELIVERY_FEE_PENCE = "500";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [{ type: "SAME_DAY", price: 1963 }],
        }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SEND247_BOT_API_URL;
    delete process.env.SHOP_ADDITIONAL_ITEM_DELIVERY_FEE_PENCE;
  });

  it("uses the first Send247 quote as the base delivery price", async () => {
    await expect(
      calculateDeliveryFee(
        [availability("sony-wh-1000xm6-black")],
        ["sony-wh-1000xm6-black"],
        "E14 5AB",
        {
          formattedAddress: "Canary Wharf, London, E14 5AB",
          postcode: "E14 5AB",
          lat: 51.5054,
          lng: -0.0235,
        },
        [1],
      ),
    ).resolves.toBe(1963);

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("adds the configured fixed fee for each additional item quantity", async () => {
    await expect(
      calculateDeliveryFee(
        [
          availability("sony-wh-1000xm6-black"),
          availability("apple-airpods-max-blue"),
        ],
        ["sony-wh-1000xm6-black", "apple-airpods-max-blue"],
        "E14 5AB",
        {
          formattedAddress: "Canary Wharf, London, E14 5AB",
          postcode: "E14 5AB",
          lat: 51.5054,
          lng: -0.0235,
        },
        [2, 1],
      ),
    ).resolves.toBe(2963);

    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
