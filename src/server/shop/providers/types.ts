import type { Product, ProductSource, Store } from "../catalog/schema";

export type AvailabilityResult = {
  productId: string;
  inStock: boolean;
  pricePence: number;
  imageUrl?: string;
  deliveryFeePence: number;
  deliveryPromise: "Delivered in 2 hours";
  checkedAt: string;
  expiresAt: string;
  privateSource: {
    storeId: string;
    branchId: string;
    retailerProductId: string;
  };
};

export type AvailabilityProvider = {
  checkAvailability(input: {
    product: Product;
    source: ProductSource;
    store: Store;
    postcode?: string;
  }): Promise<AvailabilityResult>;
};
