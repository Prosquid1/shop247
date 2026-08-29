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
