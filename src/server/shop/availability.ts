import { getProductBySlug, getStoreById, sanitizeProduct } from "./catalog";
import { checkGeminiInventory } from "./providers/gemini-search";
import { manualAvailabilityProvider } from "./providers/manual";
import { httpJsonAvailabilityProvider } from "./providers/http-json";
import type { AvailabilityProvider, StoreAdapter } from "./providers/types";
import { meetsMinimumProductPrice } from "./product-policy";
import { checkSourceProductAvailability } from "./source-link";

const providers: Record<StoreAdapter, AvailabilityProvider> = {
  manual: manualAvailabilityProvider,
  "http-json": httpJsonAvailabilityProvider,
};

// Dev-only placeholder pickup point for SHOP_SKIP_AVAILABILITY_CHECK /
// SHOP_SKIP_VERIFICATION, since that path never looks up a real retailer.
// Never used in production.
const DEV_SKIP_BRANCH = {
  name: "Dev skip-verification pickup",
  street: "London",
  city: "London",
  state: "Greater London",
  country: "United Kingdom",
  postcode: "SW1A 1AA",
  lat: 51.5074,
  lng: -0.1278,
};

export async function checkProductAvailability(
  slug: string,
  postcode?: string,
  sourceToken?: string,
) {
  if (sourceToken) {
    const sourcedResult = await checkSourceProductAvailability(sourceToken, postcode);
    return sourcedResult?.product.slug === slug ? sourcedResult : null;
  }

  const product = getProductBySlug(slug);

  if (!product) {
    return null;
  }

  if (
    process.env.SHOP_SKIP_AVAILABILITY_CHECK === "true" ||
    process.env.SHOP_SKIP_VERIFICATION === "true"
  ) {
    const checkedAt = new Date();

    return {
      product: sanitizeProduct(product),
      availability: {
        inStock: true,
        pricePence: product.defaultPricePence,
        deliveryFeePence: product.deliveryFeePence,
        totalPence: product.defaultPricePence + product.deliveryFeePence,
        deliveryPromise: "Delivered in 2 hours" as const,
        checkedAt: checkedAt.toISOString(),
        expiresAt: new Date(checkedAt.getTime() + 2 * 60 * 1000).toISOString(),
        lastPulledAt: checkedAt.toISOString(),
      },
      privateSource: {
        storeId: "skip-availability-check",
        branchId: "skip-availability-check",
        retailerProductId: product.id,
        branch: DEV_SKIP_BRANCH,
      },
    };
  }

  const enabledSources = product.sources
    .filter((source) => source.enabled)
    .sort((a, b) => a.priority - b.priority);

  if (
    process.env.SHOP_AI_INVENTORY_ENABLED === "true" ||
    enabledSources.length === 0
  ) {
    const availability = await checkGeminiInventory(product, postcode);
    const isEligibleInventory =
      availability.inStock &&
      meetsMinimumProductPrice(availability.pricePence);

    return {
      product: sanitizeProduct(product, availability.imageUrl),
      availability: {
        inStock: isEligibleInventory,
        pricePence: availability.pricePence,
        deliveryFeePence: availability.deliveryFeePence,
        totalPence: availability.pricePence + availability.deliveryFeePence,
        deliveryPromise: availability.deliveryPromise,
        checkedAt: availability.checkedAt,
        expiresAt: availability.expiresAt,
        lastPulledAt: availability.lastPulledAt || availability.checkedAt,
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

      if (
        !availability.inStock ||
        !meetsMinimumProductPrice(availability.pricePence)
      ) {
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
          lastPulledAt: availability.lastPulledAt || availability.checkedAt,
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
      lastPulledAt: checkedAt.toISOString(),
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
