import type { Product, ProductSource, Store } from "../catalog/schema";

export type StoreAdapter = "manual" | "http-json";

export type AvailabilityResult = {
  productId: string;
  inStock: boolean;
  pricePence: number;
  imageUrl?: string;
  deliveryFeePence: number;
  deliveryPromise: "Delivered in 2 hours";
  checkedAt: string;
  expiresAt: string;
  lastPulledAt?: string;
  privateSource: {
    storeId: string;
    branchId: string;
    retailerProductId: string;
    productUrl?: string;
    retailerName?: string;
    evidence?: string;
    branch?: {
      name: string;
      street: string;
      city: string;
      state: string;
      country: string;
      postcode: string;
      lat: number;
      lng: number;
    };
  };
};

export type AvailabilityProviderContext = {
  product: Product;
  source: ProductSource;
  store: Store;
  postcode?: string;
};

export interface AvailabilityProvider {
  checkAvailability(
    context: AvailabilityProviderContext,
  ): Promise<AvailabilityResult>;
}
