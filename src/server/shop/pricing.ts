import { resolveLondonAddress } from "./address";
import { getProductBySlug, getStoreById } from "./catalog";
import type { checkProductAvailability } from "./availability";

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

export async function calculateDeliveryFee(
  results: AvailabilityResult[],
  slugs: string[],
  postcode: string,
) {
  const groups = new Map<string, { result: AvailabilityResult; slug: string }[]>();
  results.forEach((result, index) => {
    const source = result.privateSource;
    const key = source ? `${source.storeId}:${source.branchId}` : `unknown:${index}`;
    groups.set(key, [...(groups.get(key) || []), { result, slug: slugs[index] }]);
  });

  const botApiUrl = process.env.SEND247_BOT_API_URL;
  // const publicApiKey = process.env.SEND247_PUBLIC_API_KEY;
  if (!botApiUrl) {
    return Array.from(groups.values()).reduce(
      (sum, group) =>
        sum + Math.max(...group.map(({ result }) => result.availability.deliveryFeePence)),
      0,
    );
  }

  const recipient = await resolveLondonAddress(postcode, postcode);
  const fees = await Promise.all(
    Array.from(groups.values()).map(async (group) => {
      const source = group[0].result.privateSource;
      if (!source) throw new Error("A retailer source is required for pricing.");
      const store = getStoreById(source.storeId);
      const branch =
        store?.branches.find((item) => item.id === source.branchId) ||
        source.branch;
      const product = getProductBySlug(group[0].slug);
      if (!branch || !product) throw new Error("Retailer pickup details are invalid.");

      const response = await fetch(
        `${botApiUrl.replace(/\/$/, "")}/api/v2/utils/calculate-price`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            // "x-clickdrop-api-key": publicApiKey,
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
      console.log({data})
      const quote = data?.data?.find((item) => item.type === "SAME_DAY") || data?.data?.[0];
      if (!response.ok || !quote || !Number.isInteger(quote.price)) {
        throw new Error("Send247 delivery pricing is unavailable.");
      }
      return quote.price!;
    }),
  );

  return fees.reduce((sum, fee) => sum + fee, 0);
}
