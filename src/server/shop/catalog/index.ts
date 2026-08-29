import {
  catalogSchema,
  type Catalog,
  type Product,
  type Store,
} from "./schema";
import { meetsMinimumProductPrice } from "../product-policy";
import { sourcedProducts } from "./sourced-products";

const catalog: Catalog = catalogSchema.parse({
  stores: [
    {
      id: "argos",
      name: "Argos",
      adapter: "manual",
      enabled: true,
      branches: [],
    },
  ],
  products: sourcedProducts,
});

export function getCatalog() {
  return catalog;
}

export function getActiveProducts(): Product[] {
  return catalog.products.filter(
    (product) =>
      product.active && meetsMinimumProductPrice(product.defaultPricePence),
  );
}

export function getProductBySlug(slug: string): Product | undefined {
  return getActiveProducts().find((product) => product.slug === slug);
}

export function getStoreById(storeId: string): Store | undefined {
  return catalog.stores.find((store) => store.id === storeId && store.enabled);
}

export function getPrimaryProductSource(product: Product) {
  return (
    [...product.sources]
      .filter((source) => source.enabled)
      .sort((a, b) => a.priority - b.priority)[0] ?? product.sources[0]
  );
}

export function getProductImage(product: Product) {
  return getPrimaryProductSource(product)?.imageUrl ?? product.image;
}

export function sanitizeProduct(product: Product, imageOverride?: string) {
  const primarySource = getPrimaryProductSource(product);

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: product.category,
    summary: product.summary,
    description: product.description,
    image: imageOverride || getProductImage(product),
    ratingAverage: product.ratingAverage ?? primarySource?.ratingAverage,
    ratingCount: product.ratingCount ?? primarySource?.ratingCount,
    lastPulledAt: product.lastPulledAt ?? primarySource?.lastPulledAt,
    defaultPricePence: product.defaultPricePence,
    packageSize: product.packageSize,
    packageCategoryId: product.packageCategoryId,
  };
}
