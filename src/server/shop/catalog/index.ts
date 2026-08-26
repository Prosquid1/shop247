import rawCatalog from "./catalog.json";
import {
  catalogSchema,
  type Catalog,
  type Product,
  type Store,
} from "./schema";

const catalog: Catalog = catalogSchema.parse(rawCatalog);

export function getCatalog() {
  return catalog;
}

export function getActiveProducts(): Product[] {
  return catalog.products.filter((product) => product.active);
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
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: product.category,
    summary: product.summary,
    description: product.description,
    image: imageOverride || getProductImage(product),
    defaultPricePence: product.defaultPricePence,
  };
}
