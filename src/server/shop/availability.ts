import { getProductBySlug, getStoreById, sanitizeProduct } from "./catalog";
import { manualAvailabilityProvider } from "./providers/manual";
import { httpJsonAvailabilityProvider } from "./providers/http-json";

const providers = {
  manual: manualAvailabilityProvider,
  "http-json": httpJsonAvailabilityProvider,
};

export async function checkProductAvailability(
  slug: string,
  postcode?: string,
) {
  const product = getProductBySlug(slug);

  if (!product) {
    return null;
  }

  const enabledSources = product.sources
    .filter((source) => source.enabled)
    .sort((a, b) => a.priority - b.priority);

  for (const source of enabledSources) {
    const store = getStoreById(source.storeId);

    if (!store) {
      continue;
    }

    const provider = providers[store.adapter];
    const availability = await provider.checkAvailability({
      product,
      source,
      store,
      postcode,
    });

    if (availability.inStock) {
      return {
        product: sanitizeProduct(product, availability.imageUrl),
        availability: {
          inStock: availability.inStock,
          pricePence: availability.pricePence,
          deliveryFeePence: availability.deliveryFeePence,
          totalPence: availability.pricePence + availability.deliveryFeePence,
          deliveryPromise: availability.deliveryPromise,
          checkedAt: availability.checkedAt,
          expiresAt: availability.expiresAt,
        },
        privateSource: availability.privateSource,
      };
    }
  }

  return {
    product: sanitizeProduct(product),
    availability: {
      inStock: false,
      pricePence: product.defaultPricePence,
      deliveryFeePence: product.deliveryFeePence,
      totalPence: product.defaultPricePence + product.deliveryFeePence,
      deliveryPromise: "Delivered in 2 hours" as const,
      checkedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
    },
    privateSource: null,
  };
}

export function toPublicAvailability(
  result: Awaited<ReturnType<typeof checkProductAvailability>>,
) {
  if (!result) {
    return null;
  }

  return {
    product: result.product,
    availability: result.availability,
  };
}
