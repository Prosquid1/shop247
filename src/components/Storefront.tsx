"use client";

import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  ChevronDown,
  Clock3,
  CreditCard,
  Grid2X2,
  List,
  Minus,
  PackageCheck,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";

import CartButton from "@/components/CartButton";
import Header from "@/components/Header";
import { formatPounds } from "@/lib/shop/money";

type Product = {
  id: string;
  slug: string;
  name: string;
  category: string;
  summary: string;
  description: string;
  image: string;
  defaultPricePence: number;
  availability?: {
    inStock: boolean;
    pricePence: number;
    deliveryFeePence: number;
    totalPence: number;
    deliveryPromise: "Delivered in 2 hours";
    checkedAt: string;
    expiresAt: string;
  };
};

type BasketItem = Product & {
  quantity: number;
};

type Quote = {
  quoteToken: string;
  productTotalPence: number;
  deliveryFeePence: number;
  totalPence: number;
  deliveryPromise: "Delivered in 2 hours";
  expiresAt: string;
};

type CheckoutDetails = {
  name: string;
  phone: string;
  email: string;
  addressLine1: string;
  note: string;
};

type SortMode = "featured" | "price-low" | "price-high";

export default function Storefront({ products }: { products: Product[] }) {
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [basketHydrated, setBasketHydrated] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("featured");
  const [postcode, setPostcode] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [checkoutComplete, setCheckoutComplete] = useState(false);
  const [checkoutDetails, setCheckoutDetails] = useState<CheckoutDetails>({
    name: "",
    phone: "",
    email: "",
    addressLine1: "",
    note: "",
  });
  const [isPending, startTransition] = useTransition();
  const [checkoutAttemptId, setCheckoutAttemptId] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `checkout-${Date.now()}`,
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
    Boolean(postcode.trim());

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
      const quantities = saved
        ? (JSON.parse(saved) as Record<string, number>)
        : {};
      restoredBasket = products.flatMap((product) => {
        const quantity = Math.min(
          10,
          Math.max(0, quantities[product.slug] || 0),
        );
        return quantity ? [{ ...product, quantity }] : [];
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
        Object.fromEntries(basket.map((item) => [item.slug, item.quantity])),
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
      queueMicrotask(() =>
        setMessage("Checkout was cancelled. Your basket is still here."),
      );
      window.history.replaceState(null, "", "/");
    }
  }, []);

  useEffect(() => {
    if (!basketHydrated || !basket.length) return;

    let isActive = true;

    Promise.all(
      basket.map((item) =>
        fetch("/api/shop/availability", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug: item.slug,
            postcode: postcode.trim() || undefined,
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
            nextItem.availability?.pricePence !== item.availability?.pricePence;

          return nextItem;
        });

        if (hasChanges) {
          setBasket(updatedBasket);
        }

        if (
          updatedBasket.some((item) => item.availability?.inStock === false)
        ) {
          setQuote(null);
          setMessage("One of your basket items is no longer in stock.");
        }
      })
      .catch(() => {
        if (isActive) {
          setMessage("We could not refresh stock for your basket.");
        }
      });

    return () => {
      isActive = false;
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

  function continueShopping() {
    setCheckoutComplete(false);
    setBasketOpen(false);
    setCheckoutAttemptId(
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `checkout-${Date.now()}`,
    );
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
            items: basket.map((item) => ({
              slug: item.slug,
              quantity: item.quantity,
            })),
          }),
        });

        const data = await response.json().catch(() => null);

        if (!isActive) return;

        if (!response.ok) {
          setQuote(null);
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
  }, [basket, basketSignature, postcode]);

  function startStripeCheckout() {
    if (!quote) {
      return;
    }

    if (
      !checkoutDetails.name.trim() ||
      !checkoutDetails.phone.trim() ||
      !checkoutDetails.addressLine1.trim() ||
      !postcode.trim()
    ) {
      setMessage("Add your contact and delivery details before continuing.");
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
          customer: {
            name: checkoutDetails.name,
            phone: checkoutDetails.phone,
            email: checkoutDetails.email || undefined,
          },
          delivery: {
            addressLine1: checkoutDetails.addressLine1,
            postcode,
            note: checkoutDetails.note || undefined,
          },
          items: basket.map((item) => ({
            slug: item.slug,
            quantity: item.quantity,
          })),
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setMessage(
          data?.error || "We could not start checkout. Please try again.",
        );
        return;
      }

      if (data?.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }

      setMessage("Stripe did not return a checkout URL. Please try again.");
    });
  }

  return (
    <>
      <Header
        actions={
          <>
            <label className="nav-search">
              <span className="sr-only">Search products</span>
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search Product"
              />
              <Search size={18} />
            </label>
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
                    <div className="rating-row" aria-label="Rated 5 stars">
                      <span>
                        {Array.from({ length: 5 }).map((_, starIndex) => (
                          <Star key={starIndex} size={13} fill="currentColor" />
                        ))}
                      </span>
                      <small>(121)</small>
                    </div>
                    <div className="product-card-footer">
                      <span className="stock-pill">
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
                      onChange={(event) => {
                        setPostcode(event.target.value);
                        setQuote(null);
                        setMessage(null);
                        setCheckoutAttemptId(crypto.randomUUID());
                      }}
                      placeholder="E14 5AB"
                    />
                  </label>

                  {!quote && postcode.trim() ? (
                    <p className="drawer-helper">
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
                          <input
                            value={checkoutDetails.addressLine1}
                            onChange={(event) =>
                              updateCheckoutField(
                                "addressLine1",
                                event.target.value,
                              )
                            }
                            placeholder="Flat 4, 12 Example Street"
                          />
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
                          and the Send247 delivery fee.
                        </p>
                        <span>
                          <ShieldCheck size={18} />
                          Stock and delivery price checked before order
                        </span>
                      </div>
                    </>
                  )}

                  {message && <p className="drawer-message">{message}</p>}

                  <button
                    type="button"
                    className="primary-action"
                    onClick={startStripeCheckout}
                    disabled={!canStartCheckout || isPending}
                  >
                    {isPending
                      ? "Opening Stripe..."
                      : "Pay goods + delivery"}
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
