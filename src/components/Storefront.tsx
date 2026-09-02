"use client";

import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  ChevronDown,
  Clock3,
  CreditCard,
  Link2,
  Minus,
  PackageCheck,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type FormEvent,
} from "react";

import CartButton from "@/components/CartButton";
import Header from "@/components/Header";
import { formatPounds } from "@/lib/shop/money";
import {
  clearLastSourcedProduct,
  getLastSourcedProduct,
  rememberSourcedProduct,
} from "@/lib/shop/sourced";

type Product = {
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
  specs?: { label: string; value: string }[];
  sourceToken?: string;
  sourceLabel?: string;
  availability?: {
    inStock: boolean;
    pricePence: number;
    deliveryFeePence: number;
    totalPence: number;
    deliveryPromise: "Delivered in 2 hours";
    checkedAt: string;
    expiresAt: string;
    lastPulledAt?: string;
  };
};

type BasketItem = Product & {
  quantity: number;
};

type StoredBasketItem =
  | number
  | {
      quantity: number;
      product?: Product;
    };

type SourceLinkResult = {
  product: Product;
};

type Quote = {
  quoteToken: string;
  productTotalPence: number;
  deliveryFeePence: number;
  serviceFeePence: number;
  totalPence: number;
  deliveryPromise: "Delivered in 2 hours";
  expiresAt: string;
};

type SelectedDeliveryAddress = AddressOption & {
  formattedAddress: string;
  postcode: string;
  latitude: number;
  longitude: number;
};

type CheckoutDetails = {
  name: string;
  phone: string;
  email: string;
  addressLine1: string;
  note: string;
};

type AddressOption = {
  id: string;
  line_1?: string;
  line_2?: string;
  line_3?: string;
  post_town?: string;
  ward?: string;
  district?: string;
  county?: string;
  postcode?: string;
  latitude?: number;
  longitude?: number;
};

type SortMode = "featured" | "price-low" | "price-high";
type FeedbackTone = "success" | "warning" | "danger" | "info";

// Bump the version whenever the wording changes, so each order records which
// terms the customer actually agreed to.
const CHECKOUT_CONSENT_VERSION = "2026-08-29";
const CHECKOUT_CONSENT_TEXT =
  "I understand Send247 buys these items from a shop on my behalf and delivers them. Same-day delivery is best-effort, within London, and only while the pickup store is open. If an item turns out to be unavailable in store, I'll be offered an alternative or refunded. The total charged covers the goods plus the delivery fee, and this is not a refundable pre-order.";

function isLikelyUkPostcode(value: string) {
  return /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(value.trim());
}

function formatAddressOption(address: AddressOption) {
  return [
    address.line_1,
    address.line_2,
    address.line_3,
    address.post_town,
    address.postcode,
  ]
    .filter(Boolean)
    .join(", ");
}

function createCheckoutAttemptId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `checkout-${Date.now()}`;
}

function formatRatingCount(count: number) {
  if (count >= 1000) {
    const compact = count / 1000;
    const formatted = Number.isInteger(compact)
      ? compact.toFixed(0)
      : compact.toFixed(1);
    return `${formatted}k`;
  }

  return count.toString();
}

function ProductRating({ product }: { product: Product }) {
  if (
    typeof product.ratingAverage !== "number" ||
    typeof product.ratingCount !== "number" ||
    product.ratingCount <= 0
  ) {
    return null;
  }

  const roundedRating = Math.round(product.ratingAverage);

  return (
    <div
      className="rating-row"
      aria-label={`${product.ratingAverage.toFixed(1)} out of 5 stars from ${product.ratingCount} reviews`}
    >
      <span aria-hidden="true">
        {Array.from({ length: 5 }).map((_, starIndex) => (
          <Star
            key={starIndex}
            size={13}
            fill={starIndex < roundedRating ? "currentColor" : "none"}
          />
        ))}
      </span>
      <small>
        {product.ratingAverage.toFixed(1)} (
        {formatRatingCount(product.ratingCount)})
      </small>
    </div>
  );
}

export default function Storefront({ products }: { products: Product[] }) {
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [basketHydrated, setBasketHydrated] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("featured");
  const [productLink, setProductLink] = useState("");
  const [sourcedProduct, setSourcedProduct] = useState<Product | null>(null);
  const [sourceMessage, setSourceMessage] = useState<string | null>(null);
  const [sourceMessageTone, setSourceMessageTone] =
    useState<FeedbackTone>("info");
  const [isSourcingProduct, setIsSourcingProduct] = useState(false);
  const [postcode, setPostcode] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<FeedbackTone>("info");
  const [addressOptions, setAddressOptions] = useState<AddressOption[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [selectedAddress, setSelectedAddress] =
    useState<SelectedDeliveryAddress | null>(null);
  const [addressLookupTone, setAddressLookupTone] =
    useState<FeedbackTone>("info");
  const [addressLookupMessage, setAddressLookupMessage] = useState<
    string | null
  >(null);
  const [checkoutComplete, setCheckoutComplete] = useState(false);
  const [checkoutDetails, setCheckoutDetails] = useState<CheckoutDetails>({
    name: "",
    phone: "",
    email: "",
    addressLine1: "",
    note: "",
  });
  const [isPending, startTransition] = useTransition();
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [checkoutAttemptId, setCheckoutAttemptId] = useState(() =>
    createCheckoutAttemptId(),
  );

  const categories = useMemo(
    () => [
      "All",
      ...Array.from(new Set(products.map((item) => item.category))),
    ],
    [products],
  );

  const basketCount = useMemo(
    () => basket.reduce((total, item) => total + item.quantity, 0),
    [basket],
  );
  const basketSignature = useMemo(
    () => basket.map((item) => `${item.slug}:${item.quantity}`).join("|"),
    [basket],
  );
  const canStartCheckout =
    Boolean(quote) &&
    Boolean(checkoutDetails.name.trim()) &&
    Boolean(checkoutDetails.phone.trim()) &&
    Boolean(checkoutDetails.addressLine1.trim()) &&
    Boolean(selectedAddress) &&
    Boolean(postcode.trim()) &&
    consentAccepted;

  const filteredProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return [...products]
      .filter((product) => {
        const matchesCategory =
          selectedCategory === "All" || product.category === selectedCategory;
        const matchesSearch =
          !query ||
          product.name.toLowerCase().includes(query) ||
          product.summary.toLowerCase().includes(query) ||
          product.category.toLowerCase().includes(query);

        return matchesCategory && matchesSearch;
      })
      .sort((first, second) => {
        if (sortMode === "featured") return 0;

        const firstPrice =
          first.availability?.pricePence ?? Number.MAX_SAFE_INTEGER;
        const secondPrice =
          second.availability?.pricePence ?? Number.MAX_SAFE_INTEGER;

        return sortMode === "price-low"
          ? firstPrice - secondPrice
          : secondPrice - firstPrice;
      });
  }, [products, searchTerm, selectedCategory, sortMode]);

  const categoryPreviews = useMemo(
    () =>
      categories
        .filter((category) => category !== "All")
        .slice(0, 6)
        .map((category) => {
          const categoryProducts = products.filter(
            (product) => product.category === category,
          );
          return {
            category,
            count: categoryProducts.length,
            image: categoryProducts[0]?.image,
          };
        }),
    [categories, products],
  );

  useEffect(() => {
    const saved = window.localStorage.getItem("send247-store-basket");
    let restoredBasket: BasketItem[] = [];
    try {
      const storedBasket = saved
        ? (JSON.parse(saved) as Record<string, StoredBasketItem>)
        : {};
      restoredBasket = Object.entries(storedBasket).flatMap(([slug, entry]) => {
        const quantityValue =
          typeof entry === "number" ? entry : Number(entry.quantity);
        const quantity = Math.min(
          10,
          Math.max(0, Number.isFinite(quantityValue) ? quantityValue : 0),
        );
        const catalogProduct = products.find(
          (product) => product.slug === slug,
        );
        const sourcedSnapshot =
          typeof entry === "object" && entry.product?.sourceToken
            ? entry.product
            : undefined;
        const product = catalogProduct || sourcedSnapshot;

        return product && quantity ? [{ ...product, quantity }] : [];
      });
    } catch {
      window.localStorage.removeItem("send247-store-basket");
    }
    queueMicrotask(() => {
      setBasket(restoredBasket);
      setBasketHydrated(true);
    });
  }, [products]);

  useEffect(() => {
    if (!basketHydrated) return;
    window.localStorage.setItem(
      "send247-store-basket",
      JSON.stringify(
        Object.fromEntries(
          basket.map((item) => [
            item.slug,
            item.sourceToken
              ? {
                  quantity: item.quantity,
                  product: item,
                }
              : item.quantity,
          ]),
        ),
      ),
    );
  }, [basket, basketHydrated]);

  useEffect(() => {
    const pendingProductSlug = window.localStorage.getItem(
      "send247-store-pending-product",
    );
    const rawPendingQuantity = window.localStorage.getItem(
      "send247-store-pending-quantity",
    );
    const pendingQuantity = Math.min(
      10,
      Math.max(0, rawPendingQuantity === null ? 1 : Number(rawPendingQuantity)),
    );

    if (!pendingProductSlug) {
      return;
    }

    const product = products.find((item) => item.slug === pendingProductSlug);

    if (product) {
      queueMicrotask(() => {
        if (pendingQuantity > 0) {
          setBasket((current) => {
            const existing = current.find((item) => item.slug === product.slug);
            if (!existing) {
              return [...current, { ...product, quantity: pendingQuantity }];
            }
            return current.map((item) =>
              item.slug === product.slug
                ? {
                    ...item,
                    quantity: Math.min(10, item.quantity + pendingQuantity),
                  }
                : item,
            );
          });
        }
        setBasketOpen(true);
      });
    }

    window.localStorage.removeItem("send247-store-pending-product");
    window.localStorage.removeItem("send247-store-pending-quantity");
  }, [products]);

  useEffect(() => {
    if (!basketHydrated) return;
    if (window.localStorage.getItem("send247-store-open-basket") !== "1") {
      return;
    }

    queueMicrotask(() => setBasketOpen(true));
    window.localStorage.removeItem("send247-store-open-basket");
  }, [basketHydrated]);

  useEffect(() => {
    // Restore the most recently sourced item so its result card is still here
    // after the visitor opens its detail page and comes back to the storefront.
    const lastSourced = getLastSourcedProduct();
    if (lastSourced) {
      queueMicrotask(() => setSourcedProduct(lastSourced));
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutStatus = params.get("checkout");

    if (checkoutStatus === "success") {
      queueMicrotask(() => {
        setBasket([]);
        setQuote(null);
        setMessage(null);
        setCheckoutComplete(true);
        setBasketOpen(true);
      });
      window.history.replaceState(null, "", "/");
      return;
    }

    if (checkoutStatus === "cancelled") {
      queueMicrotask(() => {
        setMessageTone("warning");
        setMessage("Checkout was cancelled. Your basket is still here.");
      });
      window.history.replaceState(null, "", "/");
    }
  }, []);

  useEffect(() => {
    if (!basketHydrated || !basket.length) return;

    let isActive = true;
    const timer = window.setTimeout(() => {
      Promise.all(
        basket.map((item) =>
          fetch("/api/shop/availability", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              slug: item.slug,
              postcode: postcode.trim() || undefined,
              sourceToken: item.sourceToken,
            }),
          }).then((response) =>
            response.ok ? response.json() : Promise.resolve(null),
          ),
        ),
      )
        .then((results) => {
          if (!isActive) return;

          let hasChanges = false;
          const updatedBasket = basket.map((item, index) => {
            const result = results[index];
            if (!result?.availability) return item;

            const nextItem = {
              ...item,
              image: result.product?.image || item.image,
              availability: result.availability,
            };
            hasChanges =
              hasChanges ||
              nextItem.image !== item.image ||
              nextItem.availability?.inStock !== item.availability?.inStock ||
              nextItem.availability?.pricePence !==
                item.availability?.pricePence;

            return nextItem;
          });

          if (hasChanges) {
            setBasket(updatedBasket);
          }

          if (
            updatedBasket.some((item) => item.availability?.inStock === false)
          ) {
            setQuote(null);
            setMessageTone("danger");
            setMessage("One of your basket items is no longer in stock.");
          }
        })
        .catch(() => {
          if (isActive) {
            setMessageTone("danger");
            setMessage("We could not refresh stock for your basket.");
          }
        });
    }, 500);

    return () => {
      isActive = false;
      window.clearTimeout(timer);
    };
  }, [basket, basketHydrated, basketSignature, postcode]);

  function addToBasket(product: Product) {
    setCheckoutComplete(false);
    setBasket((current) => {
      const existing = current.find((item) => item.slug === product.slug);

      if (existing) {
        return current.map((item) =>
          item.slug === product.slug
            ? { ...item, quantity: Math.min(10, item.quantity + 1) }
            : item,
        );
      }

      return [...current, { ...product, quantity: 1 }];
    });
    setBasketOpen(true);
    setQuote(null);
    setMessage(null);
  }

  function updateQuantity(slug: string, change: number) {
    setCheckoutComplete(false);
    setBasket((current) =>
      current
        .map((item) =>
          item.slug === slug
            ? {
                ...item,
                quantity: Math.min(10, Math.max(0, item.quantity + change)),
              }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
    setQuote(null);
  }

  function updateCheckoutField(field: keyof CheckoutDetails, value: string) {
    setCheckoutDetails((current) => ({ ...current, [field]: value }));
  }

  function resetSelectedAddress() {
    setSelectedAddressId("");
    setSelectedAddress(null);
    updateCheckoutField("addressLine1", "");
  }

  function handlePostcodeChange(value: string) {
    setPostcode(value);
    setQuote(null);
    setMessage(null);
    setCheckoutAttemptId(createCheckoutAttemptId());
    setAddressOptions([]);
    setAddressLookupTone("warning");
    setAddressLookupMessage(
      value.trim() && !isLikelyUkPostcode(value)
        ? "Enter a valid UK postcode to choose an address."
        : null,
    );
    resetSelectedAddress();
  }

  function handleAddressSelect(addressId: string) {
    setSelectedAddressId(addressId);
    const address = addressOptions.find((item) => item.id === addressId);

    if (
      !address ||
      !address.postcode ||
      typeof address.latitude !== "number" ||
      typeof address.longitude !== "number"
    ) {
      setSelectedAddress(null);
      updateCheckoutField("addressLine1", "");
      return;
    }

    const formattedAddress = formatAddressOption(address);
    setSelectedAddress({
      ...address,
      formattedAddress,
      postcode: address.postcode,
      latitude: address.latitude,
      longitude: address.longitude,
    });
    updateCheckoutField("addressLine1", formattedAddress);
    setPostcode(address.postcode);
  }

  function continueShopping() {
    setCheckoutComplete(false);
    setBasketOpen(false);
    setConsentAccepted(false);
    setCheckoutAttemptId(createCheckoutAttemptId());
  }

  useEffect(() => {
    if (!basket.length || !postcode.trim()) {
      return;
    }

    let isActive = true;
    const timer = window.setTimeout(() => {
      startTransition(async () => {
        setMessage(null);

        const response = await fetch("/api/shop/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            postcode,
            deliveryAddress: selectedAddress
              ? {
                  formattedAddress: selectedAddress.formattedAddress,
                  postcode: selectedAddress.postcode,
                  lat: selectedAddress.latitude,
                  lng: selectedAddress.longitude,
                }
              : undefined,
            items: basket.map((item) => ({
              slug: item.slug,
              quantity: item.quantity,
              sourceToken: item.sourceToken,
            })),
          }),
        });

        const data = await response.json().catch(() => null);

        if (!isActive) return;

        if (!response.ok) {
          setQuote(null);
          setMessageTone("danger");
          setMessage(
            data?.error || "One of these items needs a fresh stock check.",
          );
          return;
        }

        setQuote(data as Quote);
      });
    }, 500);

    return () => {
      isActive = false;
      window.clearTimeout(timer);
    };
  }, [basket, basketSignature, postcode, selectedAddress]);

  useEffect(() => {
    if (!postcode.trim() || !isLikelyUkPostcode(postcode)) {
      return;
    }

    let isActive = true;
    const timer = window.setTimeout(async () => {
      setAddressLookupTone("warning");
      setAddressLookupMessage("Finding delivery addresses...");

      const response = await fetch(
        `/api/shop/addresses?search=${encodeURIComponent(postcode)}`,
        { cache: "no-store" },
      );
      const data = await response.json().catch(() => null);

      if (!isActive) return;

      if (!response.ok || !Array.isArray(data?.data) || !data.data.length) {
        setAddressOptions([]);
        setAddressLookupTone("danger");
        setAddressLookupMessage(
          data?.error || "No addresses found for this postcode.",
        );
        return;
      }

      setAddressOptions(data.data as AddressOption[]);
      setAddressLookupTone("success");
      setAddressLookupMessage("Select the delivery address for this order.");
    }, 350);

    return () => {
      isActive = false;
      window.clearTimeout(timer);
    };
  }, [postcode]);

  function startStripeCheckout() {
    if (!quote) {
      return;
    }

    if (
      !checkoutDetails.name.trim() ||
      !checkoutDetails.phone.trim() ||
      !checkoutDetails.addressLine1.trim() ||
      !selectedAddress ||
      !postcode.trim()
    ) {
      setMessageTone("warning");
      setMessage("Add your contact details and choose a delivery address.");
      return;
    }

    if (!consentAccepted) {
      setMessageTone("warning");
      setMessage("Please tick the box to confirm you understand how it works.");
      return;
    }

    startTransition(async () => {
      setMessage(null);

      const response = await fetch("/api/shop/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": checkoutAttemptId,
        },
        body: JSON.stringify({
          quoteToken: quote.quoteToken,
          consent: {
            accepted: true,
            version: CHECKOUT_CONSENT_VERSION,
            text: CHECKOUT_CONSENT_TEXT,
            acceptedAt: new Date().toISOString(),
          },
          customer: {
            name: checkoutDetails.name,
            phone: checkoutDetails.phone,
            email: checkoutDetails.email || undefined,
          },
          delivery: {
            addressLine1: checkoutDetails.addressLine1,
            postcode,
            selectedAddress,
            note: checkoutDetails.note || undefined,
          },
          items: basket.map((item) => ({
            slug: item.slug,
            quantity: item.quantity,
            sourceToken: item.sourceToken,
          })),
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setMessageTone("danger");
        setMessage(
          data?.error || "We could not start checkout. Please try again.",
        );
        return;
      }

      if (data?.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }

      setMessageTone("danger");
      setMessage("Stripe did not return a checkout URL. Please try again.");
    });
  }

  async function sourceProductFromInput(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!productLink.trim()) {
      setSourceMessageTone("warning");
      setSourceMessage("Paste a product link first.");
      return;
    }

    setIsSourcingProduct(true);
    setSourceMessageTone("warning");
    setSourceMessage(
      "Searching Google Shopping and validating the best match...",
    );
    setSourcedProduct(null);

    try {
      const response = await fetch("/api/shop/source-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productLink }),
      });
      const data = (await response.json().catch(() => null)) as
        | SourceLinkResult
        | { error?: string }
        | null;

      setIsSourcingProduct(false);

      if (!response.ok || !data || !("product" in data)) {
        setSourceMessageTone("danger");
        setSourceMessage(
          data && "error" in data && data.error
            ? data.error
            : "We could not source that product right now.",
        );
        return;
      }

      setSourcedProduct(data.product);
      rememberSourcedProduct(data.product);
      setSourceMessageTone("success");
      setSourceMessage(
        "Found a matching item. Open its details or add it to your basket to price delivery.",
      );
    } catch {
      setIsSourcingProduct(false);
      setSourceMessageTone("danger");
      setSourceMessage("We could not source that product right now.");
    }
  }

  return (
    <>
      <Header
        actions={
          <>
            <form className="nav-search" action="/shop/search">
              <span className="sr-only">Search products</span>
              <input
                name="q"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search Product"
              />
              <Search size={18} />
            </form>
            <CartButton
              count={basketCount}
              onClick={() => setBasketOpen(true)}
            />
          </>
        }
      />

      <main className="shop-shell">
        <section className="shop-page-heading">
          <div>
            <h1>Shop</h1>
            <p>
              Curated London products with goods and delivery priced together.
            </p>
          </div>
          <nav aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <ChevronDown size={14} />
            <span>Shop</span>
          </nav>
        </section>

        <section className="source-link-hero">
          <div className="source-link-copy">
            <span>
              <Sparkles size={16} />
              New sourcing mode
            </span>
            <h2>Paste a product link. We find where to buy it.</h2>
            <p>
              Send247 checks matching Google Shopping listings, prepares the
              item as something you can buy from us, then prices pickup and
              delivery together at checkout.
            </p>
          </div>
          <form className="source-link-form" onSubmit={sourceProductFromInput}>
            <label>
              <span>Product link</span>
              <div>
                <Link2 size={18} />
                <input
                  value={productLink}
                  onChange={(event) => setProductLink(event.target.value)}
                  placeholder="https://retailer.co.uk/product/..."
                  type="url"
                />
              </div>
            </label>
            <button type="submit" disabled={isSourcingProduct || isPending}>
              {isSourcingProduct ? "Sourcing..." : "Find it for me"}
            </button>
          </form>
          {sourceMessage ? (
            <p className={`source-link-message is-${sourceMessageTone}`}>
              {sourceMessage}
            </p>
          ) : null}
          {sourcedProduct ? (
            <motion.article
              className="sourced-result-card"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
            >
              <button
                type="button"
                className="sourced-result-dismiss"
                aria-label="Dismiss sourced item"
                onClick={() => {
                  setSourcedProduct(null);
                  setSourceMessage(null);
                  clearLastSourcedProduct();
                }}
              >
                <X size={16} />
              </button>
              <Link
                className="sourced-result-image"
                href={`/shop/sourced/${sourcedProduct.slug}`}
                aria-label={`View details for ${sourcedProduct.name}`}
              >
                <Image
                  src={sourcedProduct.image}
                  alt={sourcedProduct.name}
                  fill
                  sizes="180px"
                />
              </Link>
              <div>
                <span>
                  Found via {sourcedProduct.sourceLabel || "Google Shopping"}
                </span>
                <h3>
                  <Link href={`/shop/sourced/${sourcedProduct.slug}`}>
                    {sourcedProduct.name}
                  </Link>
                </h3>
                <p>{sourcedProduct.summary}</p>
                <ProductRating product={sourcedProduct} />
              </div>
              <div className="sourced-result-action">
                <strong>
                  {formatPounds(sourcedProduct.defaultPricePence)}
                </strong>
                <button
                  type="button"
                  onClick={() => addToBasket(sourcedProduct)}
                >
                  Add sourced item
                </button>
                <Link
                  className="sourced-result-detail-link"
                  href={`/shop/sourced/${sourcedProduct.slug}`}
                >
                  View details
                </Link>
              </div>
            </motion.article>
          ) : null}
        </section>

        <section
          className="shop-category-tiles"
          aria-labelledby="popular-categories"
        >
          <h2 id="popular-categories" className="sr-only">
            Popular categories
          </h2>
          {categoryPreviews.slice(0, 5).map((item, index) => (
            <motion.button
              key={item.category}
              type="button"
              className={selectedCategory === item.category ? "active" : ""}
              onClick={() => setSelectedCategory(item.category)}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: index * 0.04 }}
            >
              {item.image ? (
                <Image
                  src={item.image}
                  alt=""
                  fill
                  sizes="(max-width: 900px) 50vw, 20vw"
                />
              ) : null}
              <span>
                <strong>{item.category}</strong>
                <small>
                  {item.count} item{item.count === 1 ? "" : "s"}
                </small>
              </span>
            </motion.button>
          ))}
        </section>

        <section id="products" className="shop-listing-section">
          <div className="shop-filter-row">
            <p>
              Showing all {filteredProducts.length} result
              {filteredProducts.length === 1 ? "" : "s"}
            </p>
            <div className="shop-toolbar-actions">
              <label className="shop-sort-control">
                <span className="sr-only">Sort products</span>
                <select
                  value={sortMode}
                  onChange={(event) =>
                    setSortMode(event.target.value as SortMode)
                  }
                  aria-label="Sort products"
                >
                  <option value="featured">Popularity</option>
                  <option value="price-low">Price low to high</option>
                  <option value="price-high">Price high to low</option>
                </select>
                <ChevronDown size={16} />
              </label>
            </div>
          </div>

          <div className="shop-section-title">
            <div>
              <p>
                {selectedCategory === "All"
                  ? "Bestseller Products"
                  : `${selectedCategory} Products`}
              </p>
              <span>Delivered in 2 hours where eligible</span>
            </div>
            {selectedCategory !== "All" ? (
              <button type="button" onClick={() => setSelectedCategory("All")}>
                Clear category
              </button>
            ) : null}
          </div>

          {filteredProducts.length ? (
            <div className="product-grid">
              {filteredProducts.map((product, index) => (
                <motion.article
                  key={product.slug}
                  className="product-card"
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: index * 0.025 }}
                >
                  <div className="product-image-wrap">
                    <Link
                      href={`/shop/${product.slug}`}
                      className="product-image"
                    >
                      <Image
                        src={product.image}
                        alt={product.name}
                        fill
                        sizes="(max-width: 800px) 100vw, 25vw"
                      />
                    </Link>
                  </div>
                  <div className="product-card-body">
                    <div className="product-title-row">
                      <h3>
                        <Link href={`/shop/${product.slug}`}>
                          {product.name}
                        </Link>
                      </h3>
                      <strong>
                        {formatPounds(
                          product.availability?.pricePence ||
                            product.defaultPricePence,
                        )}
                      </strong>
                    </div>
                    <p>{product.summary}</p>
                    <ProductRating product={product} />
                    <div className="product-card-footer">
                      <span
                        className={`stock-pill ${
                          product.availability?.inStock
                            ? "is-success"
                            : "is-warning"
                        }`}
                      >
                        {product.availability?.inStock
                          ? "In stock"
                          : "Live check"}
                      </span>
                      <button
                        type="button"
                        onClick={() => addToBasket(product)}
                      >
                        Add to Cart
                      </button>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          ) : (
            <div className="shop-empty-state">
              <Search size={28} />
              <h3>No products found</h3>
              <p>Try another search or category.</p>
            </div>
          )}
        </section>
      </main>

      <AnimatePresence>
        {basketOpen && (
          <motion.aside
            className="basket-drawer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button
              className="drawer-scrim"
              type="button"
              aria-label="Close basket"
              onClick={() => setBasketOpen(false)}
            />
            <motion.div
              className="drawer-panel"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 260, damping: 30 }}
            >
              <div className="drawer-header">
                <div>
                  <p>Review Item and Shipping</p>
                  <h2>Your basket</h2>
                </div>
                <button type="button" onClick={() => setBasketOpen(false)}>
                  <X size={22} />
                </button>
              </div>

              {checkoutComplete ? (
                <div className="checkout-success">
                  <div className="checkout-success-icon" aria-hidden="true">
                    <CheckCircle2 size={34} />
                  </div>
                  <p className="checkout-success-eyebrow">Payment confirmed</p>
                  <h3>Your order is in motion</h3>
                  <p>
                    We have received your payment and will now confirm the
                    goods, prepare pickup, and arrange Send247 delivery.
                  </p>

                  <div className="checkout-success-summary">
                    <div>
                      <span>
                        <Truck size={16} />
                        Delivery promise
                      </span>
                      <strong>Delivered in 2 hours</strong>
                    </div>
                    <div>
                      <span>
                        <PackageCheck size={16} />
                        Product confirmation
                      </span>
                      <strong>Handled by Send247</strong>
                    </div>
                    <div>
                      <span>
                        <ShieldCheck size={16} />
                        Payment
                      </span>
                      <strong>Securely processed</strong>
                    </div>
                  </div>

                  <div className="checkout-next-steps">
                    <h4>What happens next</h4>
                    <ol>
                      <li>We confirm the item is still available at source.</li>
                      <li>A Send247 courier is assigned for pickup.</li>
                      <li>You receive delivery support if anything changes.</li>
                    </ol>
                  </div>

                  <a
                    className="secondary-action"
                    href="mailto:support@send247.uk"
                  >
                    Contact Send247 support
                  </a>
                  <button
                    type="button"
                    className="primary-action"
                    onClick={continueShopping}
                  >
                    Continue shopping
                  </button>
                </div>
              ) : basket.length === 0 ? (
                <div className="empty-basket">
                  <ShoppingBag size={28} />
                  <p>Your basket is empty.</p>
                </div>
              ) : (
                <>
                  <div className="basket-items">
                    {basket.map((item) => (
                      <div key={item.slug} className="basket-item">
                        <Image src={item.image} alt="" width={76} height={76} />
                        <div>
                          <strong>{item.name}</strong>
                          <span>
                            {formatPounds(
                              item.availability?.pricePence ||
                                item.defaultPricePence,
                            )}
                          </span>
                        </div>
                        <div className="quantity-control">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.slug, -1)}
                          >
                            <Minus size={15} />
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.slug, 1)}
                          >
                            <Plus size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <label className="checkout-field">
                    <span>Delivery postcode</span>
                    <input
                      value={postcode}
                      onChange={(event) =>
                        handlePostcodeChange(event.target.value)
                      }
                      placeholder="E14 5AB"
                    />
                  </label>

                  {!quote && postcode.trim() ? (
                    <p className={`drawer-helper is-${addressLookupTone}`}>
                      {isPending
                        ? "Checking live price and availability..."
                        : "Your delivery total will appear here automatically."}
                    </p>
                  ) : null}

                  {quote && (
                    <>
                      <div className="quote-box">
                        <h3>Order Summary</h3>
                        <div>
                          <span>
                            <PackageCheck size={16} />
                            Items
                          </span>
                          <strong>
                            {formatPounds(quote.productTotalPence)}
                          </strong>
                        </div>
                        <div>
                          <span>
                            <Truck size={16} />
                            Delivery
                          </span>
                          <strong>
                            {formatPounds(quote.deliveryFeePence)}
                          </strong>
                        </div>
                        <div>
                          <span>
                            <ShieldCheck size={16} />
                            Service fee
                          </span>
                          <strong>
                            {formatPounds(quote.serviceFeePence)}
                          </strong>
                        </div>
                        <div>
                          <span>
                            <Clock3 size={16} />
                            Promise
                          </span>
                          <strong>{quote.deliveryPromise}</strong>
                        </div>
                        <div className="quote-total">
                          <span>Total</span>
                          <strong>{formatPounds(quote.totalPence)}</strong>
                        </div>
                        <p>
                          Price held until{" "}
                          {new Intl.DateTimeFormat("en-GB", {
                            hour: "2-digit",
                            minute: "2-digit",
                          }).format(new Date(quote.expiresAt))}
                        </p>
                      </div>

                      <div className="checkout-grid">
                        <label className="checkout-field">
                          <span>Name</span>
                          <input
                            value={checkoutDetails.name}
                            onChange={(event) =>
                              updateCheckoutField("name", event.target.value)
                            }
                            placeholder="Jane Smith"
                          />
                        </label>
                        <label className="checkout-field">
                          <span>Phone number</span>
                          <input
                            value={checkoutDetails.phone}
                            onChange={(event) =>
                              updateCheckoutField("phone", event.target.value)
                            }
                            placeholder="+44 7700 000000"
                          />
                        </label>
                        <label className="checkout-field checkout-field-full">
                          <span>Email optional</span>
                          <input
                            value={checkoutDetails.email}
                            onChange={(event) =>
                              updateCheckoutField("email", event.target.value)
                            }
                            placeholder="jane@example.com"
                          />
                        </label>
                        <label className="checkout-field checkout-field-full">
                          <span>Delivery address</span>
                          <select
                            value={selectedAddressId}
                            onChange={(event) =>
                              handleAddressSelect(event.target.value)
                            }
                          >
                            <option value="">
                              {addressLookupMessage ||
                                "Enter a postcode to choose an address"}
                            </option>
                            {addressOptions.map((address) => (
                              <option value={address.id} key={address.id}>
                                {formatAddressOption(address)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="checkout-field checkout-field-full">
                          <span>Delivery note optional</span>
                          <textarea
                            value={checkoutDetails.note}
                            onChange={(event) =>
                              updateCheckoutField("note", event.target.value)
                            }
                            placeholder="Leave with concierge"
                            rows={3}
                          />
                        </label>
                      </div>

                      <div className="payment-summary">
                        <h3>Payment Details</h3>
                        <span>
                          <CreditCard size={18} />
                          Goods and delivery total
                        </span>
                        <p>
                          The amount below covers the products in your basket
                          plus delivery and the Send247 service fee.
                        </p>
                        <span>
                          <ShieldCheck size={18} />
                          Stock and delivery price checked before order
                        </span>
                      </div>
                    </>
                  )}

                  {message && (
                    <p className={`drawer-message is-${messageTone}`}>
                      {message}
                    </p>
                  )}
                  <br />
                  {quote && (
                    <label className="consent-check">
                      <input
                        type="checkbox"
                        checked={consentAccepted}
                        onChange={(event) =>
                          setConsentAccepted(event.target.checked)
                        }
                      />
                      <span>{CHECKOUT_CONSENT_TEXT}</span>
                    </label>
                  )}

                  <button
                    type="button"
                    className="primary-action"
                    onClick={startStripeCheckout}
                    disabled={!canStartCheckout || isPending}
                  >
                    {isPending ? "Opening Stripe..." : "Pay goods + delivery"}
                  </button>
                </>
              )}
            </motion.div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
