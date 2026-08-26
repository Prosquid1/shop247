import { getProductBySlug, getStoreById, sanitizeProduct } from "./catalog";
import { checkAnthropicInventory } from "./providers/anthropic-search";
import { manualAvailabilityProvider } from "./providers/manual";
import { httpJsonAvailabilityProvider } from "./providers/http-json";
import { anthropicAvailabilityProvider } from "./providers/anthropic";
import type { AvailabilityProvider, StoreAdapter } from "./providers/types";

const providers: Record<StoreAdapter, AvailabilityProvider> = {
  manual: manualAvailabilityProvider,
  "http-json": httpJsonAvailabilityProvider,
  anthropic: anthropicAvailabilityProvider,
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

  if (
    process.env.SHOP_AI_INVENTORY_ENABLED === "true" ||
    enabledSources.length === 0
  ) {
    const availability = await checkAnthropicInventory(product, postcode);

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

  for (const source of enabledSources) {
    const store = getStoreById(source.storeId);

    if (!store || !store.enabled) {
      continue;
    }

    const provider = providers[store.adapter];

    if (!provider) {
      console.warn(
        `[availability] No provider registered for adapter "${store.adapter}" on store "${store.id}".`,
      );

      continue;
    }

    try {
      const availability = await provider.checkAvailability({
        product,
        source,
        store,
        postcode,
      });

      if (!availability.inStock) {
        continue;
      }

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
    } catch (error) {
      console.error(
        `[availability] Check failed for product "${product.id}" using store "${store.id}" and source "${source.retailerProductId}".`,
        error,
      );

      // Don't fail the entire availability request.
      // Try the next configured source.
      continue;
    }
  }

  const checkedAt = new Date();

  return {
    product: sanitizeProduct(product),
    availability: {
      inStock: false,
      pricePence: product.defaultPricePence,
      deliveryFeePence: product.deliveryFeePence,
      totalPence: product.defaultPricePence + product.deliveryFeePence,
      deliveryPromise: "Delivered in 2 hours" as const,
      checkedAt: checkedAt.toISOString(),
      expiresAt: new Date(checkedAt.getTime() + 2 * 60 * 1000).toISOString(),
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
