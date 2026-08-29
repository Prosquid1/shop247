import type { AvailabilityProvider } from "./types";
import { resolveSourceImage } from "../source-image";

export const manualAvailabilityProvider: AvailabilityProvider = {
  async checkAvailability({ product, source, store, postcode }) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 2 * 60 * 1000);
    const normalizedPostcode = postcode?.trim().toUpperCase();
    const preferredBranch = normalizedPostcode
      ? store.branches.find((branch) =>
          normalizedPostcode.startsWith(branch.postcode.slice(0, 2)),
        )
      : undefined;
    const branchId =
      preferredBranch?.id ||
      source.branchIds[0] ||
      store.branches[0]?.id ||
      "manual-source";

    return {
      productId: product.id,
      inStock: source.manualInStock ?? false,
      pricePence: source.manualPricePence ?? product.defaultPricePence,
      imageUrl: await resolveSourceImage(source),
      deliveryFeePence: product.deliveryFeePence,
      deliveryPromise: "Delivered in 2 hours",
      checkedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      lastPulledAt: now.toISOString(),
      privateSource: {
        storeId: store.id,
        branchId,
        retailerProductId: source.retailerProductId,
      },
    };
  },
};
