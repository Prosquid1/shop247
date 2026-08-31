// Products sourced from a pasted link are ephemeral: they are not in the
// catalog and only exist as a signed `sourceToken`. We remember the ones a
// visitor has sourced in localStorage so their detail page can be opened
// directly at /shop/sourced/[slug].

export type ProductSpec = { label: string; value: string };

export type SourcedProduct = {
  id: string;
  slug: string;
  name: string;
  category: string;
  summary: string;
  description: string;
  image: string;
  ratingAverage?: number;
  ratingCount?: number;
  lastPulledAt?: string;
  defaultPricePence: number;
  packageSize?: "s" | "m" | "l" | "xl";
  packageCategoryId?: string;
  specs?: ProductSpec[];
  sourceToken?: string;
  sourceLabel?: string;
};

const SOURCED_PRODUCTS_KEY = "send247-sourced-products";
const LAST_SOURCED_KEY = "send247-last-sourced";
const MAX_REMEMBERED = 24;

function readMap(): Record<string, SourcedProduct> {
  if (typeof window === "undefined") return {};

  try {
    const raw = window.localStorage.getItem(SOURCED_PRODUCTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SourcedProduct>) : {};
  } catch {
    return {};
  }
}

export function rememberSourcedProduct(product: SourcedProduct) {
  if (typeof window === "undefined" || !product.sourceToken) return;

  try {
    const map = readMap();
    map[product.slug] = product;

    // Keep the store small by dropping the oldest remembered entries.
    const slugs = Object.keys(map);
    if (slugs.length > MAX_REMEMBERED) {
      for (const staleSlug of slugs.slice(0, slugs.length - MAX_REMEMBERED)) {
        delete map[staleSlug];
      }
    }

    window.localStorage.setItem(SOURCED_PRODUCTS_KEY, JSON.stringify(map));
    window.localStorage.setItem(LAST_SOURCED_KEY, product.slug);
  } catch {
    // Ignore storage failures (private mode, quota, disabled storage).
  }
}

export function getSourcedProduct(slug: string): SourcedProduct | null {
  return readMap()[slug] || null;
}

// The most recently sourced product, so the storefront can restore its result
// card when the visitor returns from a detail page instead of losing it.
export function getLastSourcedProduct(): SourcedProduct | null {
  if (typeof window === "undefined") return null;

  try {
    const slug = window.localStorage.getItem(LAST_SOURCED_KEY);
    return slug ? getSourcedProduct(slug) : null;
  } catch {
    return null;
  }
}

export function clearLastSourcedProduct() {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(LAST_SOURCED_KEY);
  } catch {
    // Ignore storage failures.
  }
}

const BASKET_KEY = "send247-store-basket";
const OPEN_BASKET_KEY = "send247-store-open-basket";

// Add a sourced product to the basket in the same shape the storefront restores
// ({ quantity, product } for sourced items), and ask it to open the basket on
// arrival. Used by pages outside the storefront (search, detail).
export function addSourcedProductToBasket(product: SourcedProduct, quantity = 1) {
  if (typeof window === "undefined") return;

  try {
    rememberSourcedProduct(product);

    const raw = window.localStorage.getItem(BASKET_KEY);
    const basket = raw
      ? (JSON.parse(raw) as Record<string, unknown>)
      : {};
    const existing = basket[product.slug];
    const currentQty =
      typeof existing === "number"
        ? existing
        : Number((existing as { quantity?: number })?.quantity) || 0;
    const nextQty = Math.min(10, Math.max(0, currentQty) + quantity);

    basket[product.slug] = { quantity: nextQty, product };
    window.localStorage.setItem(BASKET_KEY, JSON.stringify(basket));
    window.localStorage.setItem(OPEN_BASKET_KEY, "1");
  } catch {
    // Ignore storage failures.
  }
}
