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

type GoogleGeocodeResponse = {
  status: string;
  results?: Array<{
    formatted_address: string;
    geometry: { location: { lat: number; lng: number } };
    address_components: Array<{
      long_name: string;
      short_name: string;
      types: string[];
    }>;
  }>;
};

function component(
  components: NonNullable<GoogleGeocodeResponse["results"]>[number]["address_components"],
  type: string,
) {
  return components.find((item) => item.types.includes(type))?.long_name || "";
}

export async function resolveLondonAddress(
  addressLine1: string,
  postcode: string,
): Promise<ResolvedAddress> {
  const normalizedPostcode = normalizePostcode(postcode);
  if (!isLondonPostcode(normalizedPostcode)) {
    throw new Error("This address is outside our current London delivery area.");
  }

  const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("GOOGLE_MAPS_SERVER_API_KEY is required in production.");
    }
    return {
      formattedAddress: `${addressLine1}, ${normalizedPostcode}`,
      postcode: normalizedPostcode,
      city: "London",
      state: "London",
      country: "United Kingdom",
      lat: 51.5074,
      lng: -0.1278,
    };
  }

  const query = new URLSearchParams({
    address: `${addressLine1}, ${normalizedPostcode}, United Kingdom`,
    key: apiKey,
    components: "country:GB",
  });
  const response = await fetch(
    `https://maps.googleapis.com/maps/api/geocode/json?${query.toString()}`,
    { cache: "no-store" },
  );
  const data = (await response.json()) as GoogleGeocodeResponse;
  const result = data.results?.[0];

  if (!response.ok || data.status !== "OK" || !result) {
    throw new Error("We could not verify this delivery address.");
  }

  const resolvedPostcode = normalizePostcode(
    component(result.address_components, "postal_code"),
  );
  if (!resolvedPostcode || !isLondonPostcode(resolvedPostcode)) {
    throw new Error("This address is outside our current London delivery area.");
  }

  return {
    formattedAddress: result.formatted_address,
    postcode: resolvedPostcode,
    city:
      component(result.address_components, "postal_town") ||
      component(result.address_components, "locality") ||
      "London",
    state: component(result.address_components, "administrative_area_level_1"),
    country: component(result.address_components, "country") || "United Kingdom",
    lat: result.geometry.location.lat,
    lng: result.geometry.location.lng,
  };
}
