import { afterEach, describe, expect, it } from "vitest";

import {
  buildCandidateFallbackOrder,
  explainShoppingCandidateRejections,
  isKnownInStoreRetailer,
  isKnownOnlineOnlyRetailer,
  isPickupCapableShoppingCandidate,
  type ShoppingCandidate,
} from "./gemini-search";

function candidate(
  source: string,
  inShop = false,
): ShoppingCandidate {
  return {
    title: "Apple AirPods Max",
    source,
    pricePence: 49900,
    productUrl: "https://www.google.co.uk/shopping/product/example",
    inShop,
  };
}

describe("Google Shopping pickup eligibility", () => {
  afterEach(() => {
    delete process.env.SHOP_PICKUP_RETAILER_ALLOWLIST;
    delete process.env.SHOP_ONLINE_ONLY_RETAILER_BLOCKLIST;
  });

  it("blocks online-only and marketplace retailers even when a listing is marked in-shop", () => {
    expect(isKnownOnlineOnlyRetailer("Amazon.co.uk")).toBe(true);
    expect(isPickupCapableShoppingCandidate(candidate("Amazon.co.uk", true))).toBe(
      false,
    );
    expect(isPickupCapableShoppingCandidate(candidate("eBay", true))).toBe(false);
  });

  it("allows known physical-store retailers and Google in-shop listings", () => {
    expect(isKnownInStoreRetailer("Argos")).toBe(true);
    expect(isPickupCapableShoppingCandidate(candidate("Argos"))).toBe(true);
    expect(isPickupCapableShoppingCandidate(candidate("London Camera Store", true))).toBe(
      true,
    );
  });

  it("rejects unknown retailers unless Google Shopping marks them as in-shop", () => {
    expect(isPickupCapableShoppingCandidate(candidate("Random Online Gadgets"))).toBe(
      false,
    );
    expect(
      isPickupCapableShoppingCandidate(candidate("Random Online Gadgets", true)),
    ).toBe(true);
  });

  it("supports comma-separated retailer policy overrides", () => {
    process.env.SHOP_PICKUP_RETAILER_ALLOWLIST = "Local Camera House";
    process.env.SHOP_ONLINE_ONLY_RETAILER_BLOCKLIST = "Dropship Direct";

    expect(isPickupCapableShoppingCandidate(candidate("Local Camera House"))).toBe(
      true,
    );
    expect(isPickupCapableShoppingCandidate(candidate("Dropship Direct", true))).toBe(
      false,
    );
  });

  it("orders the selected candidate before validated fallback candidates", () => {
    const candidates = [
      candidate("Argos"),
      candidate("Currys"),
      candidate("John Lewis"),
    ];

    expect(buildCandidateFallbackOrder(candidates, 1, [2, 1, 10, "0"])).toEqual([
      candidates[1],
      candidates[2],
    ]);
  });

  it("explains when all Google Shopping candidates are refurbished or second-hand", () => {
    expect(
      explainShoppingCandidateRejections([
        {
          reason: "refurbished_or_second_hand",
          title: "Bose QuietComfort Ultra Wireless Headphones",
          source: "Bose UK",
          pricePence: 26995,
          secondHandCondition: "refurbished",
        },
      ]),
    ).toContain("marked as refurbished");
  });
});
