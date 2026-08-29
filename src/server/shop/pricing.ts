import { resolveLondonAddress } from "./address";
import { getProductBySlug, getStoreById } from "./catalog";
import type { checkProductAvailability } from "./availability";
import { isLondonPostcode, normalizePostcode } from "./security";

type AvailabilityResult = NonNullable<
  Awaited<ReturnType<typeof checkProductAvailability>>
>;

type PricingResponse = {
  data?: Array<{
    price?: number;
    type?: string;
    service?: string;
  }>;
};

const DEFAULT_ADDITIONAL_ITEM_DELIVERY_FEE_PENCE = 500;

export function getAdditionalItemDeliveryFeePence() {
  const configured = process.env.SHOP_ADDITIONAL_ITEM_DELIVERY_FEE_PENCE;

  if (!configured) return DEFAULT_ADDITIONAL_ITEM_DELIVERY_FEE_PENCE;

  const fee = Number(configured);
  if (!Number.isInteger(fee) || fee < 0) {
    throw new Error(
      "SHOP_ADDITIONAL_ITEM_DELIVERY_FEE_PENCE must be a non-negative integer.",
    );
  }

  return fee;
}

export async function calculateDeliveryFee(
  results: AvailabilityResult[],
  slugs: string[],
  postcode: string,
  deliveryAddress?: {
    formattedAddress: string;
    postcode: string;
    lat: number;
    lng: number;
  },
  quantities: number[] = slugs.map(() => 1),
) {
  const botApiUrl = process.env.SEND247_BOT_API_URL;
  if (!botApiUrl) {
    throw new Error("Send247 quote endpoint is required for delivery pricing.");
  }

  const publicApiKey = process.env.SEND247_PUBLIC_API_KEY;

  const firstResult = results[0];
  const firstSlug = slugs[0];
  const totalItems = quantities.reduce(
    (total, quantity) => total + Math.max(0, quantity),
    0,
  );
  if (!firstResult || !firstSlug || totalItems < 1) {
    throw new Error("At least one available product is required for pricing.");
  }

  const recipient = deliveryAddress
    ? {
        formattedAddress: deliveryAddress.formattedAddress,
        postcode: normalizePostcode(deliveryAddress.postcode),
        lat: deliveryAddress.lat,
        lng: deliveryAddress.lng,
      }
    : await resolveLondonAddress(postcode, postcode);

  if (!isLondonPostcode(recipient.postcode)) {
    throw new Error("This address is outside our current London delivery area.");
  }

  const source = firstResult.privateSource;
  if (!source) throw new Error("A retailer source is required for pricing.");
  const store = getStoreById(source.storeId);
  const branch =
    store?.branches.find((item) => item.id === source.branchId) ||
    source.branch;
  const product = getProductBySlug(firstSlug) || firstResult.product;
  if (!branch || !product) throw new Error("Retailer pickup details are invalid.");

  const response = await fetch(
    `${botApiUrl.replace(/\/$/, "")}/api/v2/utils/calculate-price`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(publicApiKey ? { "x-clickdrop-api-key": publicApiKey } : {}),
      },
      body: JSON.stringify({
        sender: {
          lng: branch.lng,
          lat: branch.lat,
          postal_code: branch.postcode,
          address: `${branch.street}, ${branch.city}, ${branch.postcode}`,
        },
        recipients: [
          {
            lng: recipient.lng,
            lat: recipient.lat,
            postal_code: recipient.postcode,
            address: recipient.formattedAddress,
          },
        ],
        package_size: product.packageSize,
        package_category: product.packageCategoryId,
      }),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    },
  );
  const data = (await response.json().catch(() => null)) as PricingResponse | null;
  const quote = data?.data?.find((item) => item.type === "SAME_DAY") || data?.data?.[0];
  const quotedPrice = quote?.price;
  if (
    !response.ok ||
    typeof quotedPrice !== "number" ||
    !Number.isInteger(quotedPrice)
  ) {
    throw new Error("Send247 delivery pricing is unavailable.");
  }

  const additionalItems = Math.max(0, totalItems - 1);

  return quotedPrice + additionalItems * getAdditionalItemDeliveryFeePence();
}
