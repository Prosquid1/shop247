import { describe, expect, it } from "vitest";

import {
  hashToken,
  isLondonPostcode,
  normalizePostcode,
  secureEqual,
} from "./security";

describe("shop security helpers", () => {
  it("normalises UK postcodes", () => {
    expect(normalizePostcode("  sw1a   1aa ")).toBe("SW1A 1AA");
  });

  it("recognises London delivery postcodes", () => {
    expect(isLondonPostcode("E14 5AB")).toBe(true);
    expect(isLondonPostcode("SW1A 1AA")).toBe(true);
    expect(isLondonPostcode("M1 1AA")).toBe(false);
  });

  it("hashes and safely compares tokens", () => {
    expect(hashToken("token")).toHaveLength(64);
    expect(secureEqual("same", "same")).toBe(true);
    expect(secureEqual("same", "different")).toBe(false);
  });
});
