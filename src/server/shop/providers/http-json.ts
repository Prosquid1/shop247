import type { AvailabilityProvider } from "./types";
import { isExternalImageUrl, resolveSourceImage } from "../source-image";

type RetailerAvailabilityResponse = {
  inStock: boolean;
  pricePence: number;
  branchId?: string;
  imageUrl?: string;
};

function isValidImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.startsWith("/")) return true;
  return isExternalImageUrl(value);
}

export const httpJsonAvailabilityProvider: AvailabilityProvider = {
  async checkAvailability({ product, source, store, postcode }) {
    if (!store.availabilityEndpoint) {
      throw new Error(`Retailer endpoint is missing for ${store.id}.`);
    }

    const token = store.authTokenEnv
      ? process.env[store.authTokenEnv]
      : undefined;
    if (store.authTokenEnv && !token) {
      throw new Error(`${store.authTokenEnv} is required for ${store.id}.`);
    }

    const query = new URLSearchParams({
      sku: source.retailerProductId,
      postcode: postcode || "",
      branches: source.branchIds.join(","),
    });
    const response = await fetch(
      `${store.availabilityEndpoint}?${query.toString()}`,
      {
        cache: "no-store",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok) {
      throw new Error(`Retailer availability failed for ${store.id}.`);
    }

    const data = (await response.json()) as RetailerAvailabilityResponse;
    if (
      typeof data.inStock !== "boolean" ||
      !Number.isInteger(data.pricePence) ||
      data.pricePence < 0 ||
      (data.imageUrl !== undefined && !isValidImageUrl(data.imageUrl))
    ) {
      throw new Error(
        `Retailer availability response is invalid for ${store.id}.`,
      );
    }
    const branchId =
      data.branchId && source.branchIds.includes(data.branchId)
        ? data.branchId
        : source.branchIds[0];
    const checkedAt = new Date();

    return {
      productId: product.id,
      inStock: data.inStock,
      pricePence: data.pricePence,
      imageUrl: data.imageUrl || (await resolveSourceImage(source)),
      deliveryFeePence: product.deliveryFeePence,
      deliveryPromise: "Delivered in 2 hours",
      checkedAt: checkedAt.toISOString(),
      expiresAt: new Date(checkedAt.getTime() + 2 * 60 * 1000).toISOString(),
      lastPulledAt: checkedAt.toISOString(),
      privateSource: {
        storeId: store.id,
        branchId,
        retailerProductId: source.retailerProductId,
      },
    };
  },
};
