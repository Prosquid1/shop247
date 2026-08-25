import crypto from "node:crypto";

export function normalizePostcode(postcode: string) {
  return postcode.trim().toUpperCase().replace(/\s+/g, " ");
}

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function secureEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export function createAccessToken() {
  return crypto.randomBytes(24).toString("base64url");
}

export function isLondonPostcode(postcode: string) {
  const outward = normalizePostcode(postcode).split(" ")[0];
  return /^(E|EC|N|NW|SE|SW|W|WC|BR|CR|DA|EN|HA|IG|KT|RM|SM|TW|UB|WD)\d/i.test(
    outward,
  );
}

export function requireProductionSecret(
  name: string,
  developmentFallback: string,
) {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${name} is required in production.`);
  }
  return developmentFallback;
}
