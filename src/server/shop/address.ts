import { isLondonPostcode, normalizePostcode } from "./security";

export type ResolvedAddress = {
  formattedAddress: string;
  postcode: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lng: number;
};

type Send247AddressResult = {
  line_1?: string;
  line_2?: string;
  line_3?: string;
  post_town?: string;
  ward?: string;
  district?: string;
  county?: string;
  postcode?: string;
  latitude?: number;
  longitude?: number;
};

type Send247SearchResponse = {
  data?: Send247AddressResult[];
};

function formatAddress(result: Send247AddressResult, fallbackPostcode: string) {
  return (
    [
      result.line_1,
      result.line_2,
      result.line_3,
      result.post_town,
      result.postcode || fallbackPostcode,
    ]
      .filter(Boolean)
      .join(", ") || fallbackPostcode
  );
}

export async function resolveLondonAddress(
  addressLine1: string,
  postcode: string,
): Promise<ResolvedAddress> {
  const normalizedPostcode = normalizePostcode(postcode);
  if (!isLondonPostcode(normalizedPostcode)) {
    throw new Error("This address is outside our current London delivery area.");
  }

  const botApiUrl = process.env.SEND247_BOT_API_URL;
  if (!botApiUrl) {
    throw new Error("Send247 address lookup is required for delivery pricing.");
  }

  const search = normalizedPostcode.replace(/\s+/g, "");
  const response = await fetch(
    `${botApiUrl.replace(/\/$/, "")}/utils/search-postcode?search=${encodeURIComponent(search)}`,
    { cache: "no-store", signal: AbortSignal.timeout(10_000) },
  );
  const data = (await response.json().catch(() => null)) as Send247SearchResponse | null;
  const results = data?.data;

  if (!response.ok || !Array.isArray(results) || !results.length) {
    throw new Error("We could not verify this delivery address.");
  }

  const match =
    results.find(
      (item) =>
        typeof item.latitude === "number" &&
        typeof item.longitude === "number" &&
        formatAddress(item, normalizedPostcode)
          .toLowerCase()
          .includes(addressLine1.trim().toLowerCase()),
    ) || results.find((item) => typeof item.latitude === "number" && typeof item.longitude === "number");

  if (!match || typeof match.latitude !== "number" || typeof match.longitude !== "number") {
    throw new Error("We could not verify this delivery address.");
  }

  const resolvedPostcode = normalizePostcode(match.postcode || normalizedPostcode);
  if (!isLondonPostcode(resolvedPostcode)) {
    throw new Error("This address is outside our current London delivery area.");
  }

  return {
    formattedAddress: formatAddress(match, resolvedPostcode),
    postcode: resolvedPostcode,
    city: match.post_town || match.ward || "London",
    state: match.district || match.county || "Greater London",
    country: "United Kingdom",
    lat: match.latitude,
    lng: match.longitude,
  };
}
