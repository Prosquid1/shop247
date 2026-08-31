# Send247 Store — Technical Handover

Audience: engineers taking over `store-send247`. Pairs with the business handover in [HANDOVER-BUSINESS.md](HANDOVER-BUSINESS.md) and the older narrative in [app-overview.md](app-overview.md).

---

## 1. What it is

A Next.js (App Router) storefront where a customer either buys a **catalogue product** or **pastes any UK product link** and we source it from a real shop, then Send247 couriers collect it and deliver in ~2 hours. The store owns no stock: at checkout the courier's pickup point is the real branch of whatever retailer the item was sourced from.

**Stack:** Next.js + React 19, TypeScript, `@google/genai` (Gemini), SerpApi (Google Shopping + Google Maps), Stripe Checkout, Postgres (`pg`, optional), Resend (optional email), Vitest. Deploys on Vercel.

---

## 2. Repo map

```
src/app/                      Routes (App Router)
  page.tsx                    "/" re-exports shop/page (the storefront)
  shop/[slug]/page.tsx        Catalogue product detail (server, from catalog.json)
  shop/sourced/[slug]/page.tsx  Link-sourced product detail (client, localStorage-backed)
  shop/category/... london/...  SEO landing pages
  api/shop/
    source-link/route.ts      Paste-a-link sourcing
    quote/route.ts            Price + stock check, signs a 2-min quote
    checkout/route.ts         Re-verifies, creates Stripe session
    availability/route.ts     Live stock/price for a slug (+ optional sourceToken)
    addresses/route.ts        Send247 postcode -> address lookup
    products/route.ts, products/[slug]/route.ts

src/components/               Storefront.tsx (main client app), ProductDetail.tsx,
                              SourcedProductView.tsx, Header/Footer/CartButton, etc.
src/lib/shop/                 money.ts, sourced.ts (localStorage helpers for sourced items)
src/server/shop/
  source-link.ts              Link sourcing pipeline (the core of recent work)
  providers/gemini-search.ts  Google Shopping + Maps + Gemini validation/grounding
  providers/manual.ts, http-json.ts   Catalogue availability adapters
  quote.ts, pricing.ts        Quote signing + Send247 delivery pricing
  availability.ts             Dispatch: sourced token vs catalogue product
  checkout.ts                 Stripe session creation + verification
  catalog/                    catalog.json + schema + loaders
  orders/                     repository.ts (Postgres or in-memory), types.ts
  address.ts, security.ts, rate-limit.ts, notifications.ts, product-policy.ts
scripts/                      migrate.mjs, check-production.mjs, generate-catalog.mjs
```

---

## 3. Two product paths

### A. Catalogue products
Defined in `src/server/shop/catalog/catalog.json`. Availability comes from a store `adapter`:
- `manual` — dev only, trusts catalogue price.
- `http-json` — calls an approved retailer availability endpoint (`authTokenEnv`, e.g. `RETAILER_API_TOKEN`).
- Gemini inventory (`checkGeminiInventory`) can discover current London availability when `SHOP_AI_INVENTORY_ENABLED=true`.

### B. Link-sourced products (`source-link.ts`) — the pipeline recent work extended
Customer pastes a URL. Stages, in order:

1. **Read the page** (`readProductPage`): direct fetch → if blocked, optional scraper (off by default) → extract title/description/image.
2. **If the page is blocked/opaque** (unreadable + link has no product name, e.g. Argos `/product/1346275`): **Gemini + Google Search grounding** (`resolveProductNameFromUrl`) recovers the product name from Google's index. Retries once (grounding is non-deterministic). If still nothing → specific "couldn't identify" error.
3. **Google Shopping search** (SerpApi) for the product → real candidate listings. Filters out missing-data, refurbished/second-hand, below-minimum-price (each with a specific reason).
4. **Gemini validation** (`askGeminiToSource`): picks the same-product candidate and judges physical-pickup suitability.
5. **Online-only fallback** (`SHOP_PICKUP_FALLBACK_SEARCH`): if only online-only sellers matched (e.g. a PlayStation Direct link), re-search biased toward pickup retailers (Argos/John Lewis/Currys/Smyths/GAME) for the **same** product and re-validate.
6. **Maps-verified fallback** (`SHOP_MAPS_PICKUP_VERIFICATION`): for specialist retailers not on the allowlist (e.g. African/Caribbean grocers), Gemini selects same-product listings *without* the store judgement, then **Google Maps** confirms the retailer has a real London branch (`retailerHasLondonPresence`, strict brand-name match — no blind first-result fallback).
7. **Prefer the pasted retailer** (`preferSubmittedRetailerCandidate`): if the page was readable and the retailer the customer actually pasted (matched via `og:site_name` + hostname brand) is itself a valid same-product candidate at a valid price, it's promoted to primary — so an Argos link sources from Argos rather than defaulting to e.g. Smyths.
8. If nothing qualifies → the most specific reason (refurbished / only-online / couldn't-identify).

The result is a signed, 30-minute **sourceToken** carrying the primary retailer + up to 4 `fallbackSources`, plus real product **`specs`** (Gemini returns up to 5 specs stated on the page/listings; no guessing). Sourced products are **not** in the catalogue; the client remembers them in `localStorage` (`src/lib/shop/sourced.ts`) so `/shop/sourced/[slug]` can render a detail page (with a Specifications table).

**Customer-facing copy:** the product name/summary/description are run through `stripRetailerMentions` (and Gemini is instructed not to name shops) so no retailer name appears in customer text — it never contradicts or leaks the pickup store. The displayed `sourceLabel` is tidied by `tidyRetailerName` (drops "online", domain suffixes, "- X Seller" tails); the **raw** retailer name is kept in the token for Maps branch lookups.

### Keyword search (products we don't stock)
The storefront search box filters the catalogue live while typing; **submitting** navigates to `/shop/search?q=` (`src/app/shop/search/page.tsx`, client). That page calls `GET /api/shop/search` → `sourceProductsFromQuery(query)`: Google Shopping candidates for the query → `askGeminiToSearch` returns a **list** of genuine, new, walk-in-purchasable products (retailer name kept out of copy, real specs) → each becomes an addable sourced product with its own token. Per-item Maps/opening-hours checks are deferred to quote/checkout (same as link sourcing). Results are remembered in `localStorage` so their detail pages and add-to-basket work, and cached per query in `sessionStorage` (20 min) so returning from a detail page restores them instantly instead of re-running a slow, paid search. Google Shopping runs with a 15s timeout and the Gemini validation with a 25s bound; a timeout returns a friendly retry message rather than a raw abort.

### Checkout for sourced items
`checkSourceProductAvailability(token, postcode)` iterates primary→fallback retailers and takes the first whose `findNearestBranch` (Google Maps near the customer) succeeds; that branch becomes the Send247 pickup/sender address. Selection is by match order + branch findability — **not** price or distance (see Deferred work).

---

**Store opening hours (never hardcoded):** the branch lookup (`queryNearestBranch`) reads each branch's live Google Maps `open_state`; `isBranchOpenNow` interprets it. At availability/quote time the code prefers an open branch and, if the only option is closed, blocks with the reopen time (`SHOP_STORE_HOURS_CHECK`, default on; unknown hours fail open so we never wrongly block). Applies to both sourced and catalogue products.

## 4. Quote → Checkout

1. `/api/shop/quote` re-checks each item's stock/price, resolves the retailer branch as sender, calls the Send247 pricing API (`SEND247_BOT_API_URL` → `/api/v2/utils/calculate-price`) for the delivery fee, and returns an HMAC-signed quote valid 2 minutes (`SHOP_QUOTE_SIGNING_SECRET`).
2. `/api/shop/checkout` verifies the quote token, re-verifies basket/price/stock/London address, then creates a **Stripe Checkout Session** (`STRIPE_SECRET_KEY`).
3. Stripe redirects to `/?checkout=success|cancelled`; the storefront clears the basket and shows confirmation.

Tokens are signed with HMAC-SHA256 (`security.ts`). Sourced-product tokens use `SHOP_SOURCE_SIGNING_SECRET`; quote tokens use `SHOP_QUOTE_SIGNING_SECRET`.

**Checkout consent:** a mandatory checkbox above Pay gates checkout (client `canStartCheckout` + server schema requires `consent.accepted === true`). The agreed terms — version, full text, timestamp — are written to the Stripe **session and payment-intent metadata** (`consent_version`, `consent_accepted_at`, `consent_text`) so there's durable evidence for chargeback/dispute defence. Wording lives in `CHECKOUT_CONSENT_TEXT`/`CHECKOUT_CONSENT_VERSION` in `Storefront.tsx` — bump the version when the text changes.

---

## 5. Environment variables

`cp .env.example .env.local`. `npm run check:production` fails while values are placeholders.

**Required for a production deploy** (enforced by `scripts/check-production.mjs`): `NEXT_PUBLIC_SITE_URL`, `DATABASE_URL`, `SHOP_QUOTE_SIGNING_SECRET`, `STRIPE_SECRET_KEY`, `SERPAPI_API_KEY`, `GEMINI_API_KEY`, `SEND247_BOT_API_URL`. Everything else is optional or has a default. `SEND247_PUBLIC_API_KEY` is optional (sent as `x-clickdrop-api-key` only when set).

### Core / platform
| Var | Meaning |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Public base URL (canonical + Open Graph). |
| `VERCEL_URL` | Auto-set by Vercel; used as a base-URL fallback. |
| `NODE_ENV` | Standard Node environment. |
| `DATABASE_URL` | Postgres connection string for order persistence. Unset ⇒ in-memory orders (dev). |
| `DATABASE_SSL` | `true` to require SSL for Postgres. |

### Secrets / payments
| Var | Meaning |
|---|---|
| `SHOP_QUOTE_SIGNING_SECRET` | HMAC secret signing the 2-minute delivery quote token. Use a long random value. |
| `SHOP_SOURCE_SIGNING_SECRET` | HMAC secret signing the 30-minute sourced-product token. Independent random value. |
| `STRIPE_SECRET_KEY` | Stripe API key for Checkout Sessions. |

### Sourcing / search (SerpApi + Gemini)
| Var | Meaning |
|---|---|
| `SERPAPI_API_KEY` | SerpApi key — powers Google Shopping (candidates) **and** Google Maps (branch lookup / presence). |
| `SHOP_TARGET_LOCATION` | Location string for Google Shopping. Default `London, United Kingdom`. |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | Gemini API key (`@google/genai`). Must have **Google Search grounding** enabled for blocked-link resolution. |
| `GEMINI_MODEL` | Gemini model id. Default `gemini-3.6-flash`. |
| `SHOP_AI_INVENTORY_ENABLED` | `true` to use Gemini inventory discovery for **catalogue** products. |
| `SHOP_INVENTORY_REFRESH_INTERVAL_MS` | Cache TTL for AI inventory results (integer ≥ 60000). Default 1800000 (30 min). |
| `SHOP_PICKUP_RETAILER_ALLOWLIST` | Comma list overriding the default walk-in retailers. |
| `SHOP_ONLINE_ONLY_RETAILER_BLOCKLIST` | Comma list overriding the default online-only retailers (Amazon, eBay, Very, AO…). |

### Sourcing fallbacks (added in the recent work — all default ON except the scraper)
| Var | Meaning |
|---|---|
| `SHOP_GEMINI_URL_RESOLVER` | `false` disables Gemini+grounding identification of blocked/opaque links. |
| `SHOP_PICKUP_FALLBACK_SEARCH` | `false` disables the pickup-biased re-search when a link is online-only. |
| `SHOP_MAPS_PICKUP_VERIFICATION` | `false` disables Maps-verified acceptance of specialist walk-in retailers. |
| `SHOP_SCRAPER_ENABLED` | `true` enables the scraper/proxy fallback for pages that block direct reads. **Off by default.** |
| `SHOP_SCRAPER_ENDPOINT` | Scraper base URL that accepts `?url=` (ScraperAPI-style). |
| `SHOP_SCRAPER_API_KEY` | Scraper provider key (appended as `api_key`). |
| `SHOP_SCRAPER_RENDER` | `true` to ask the scraper to JS-render the page. |
| `SHOP_STORE_HOURS_CHECK` | `false` disables blocking checkout when the pickup store is closed (live Google Maps hours). On by default. |

### Delivery / Send247
| Var | Meaning |
|---|---|
| `SEND247_BOT_API_URL` | Base URL of the Send247 courier pricing + address API. Required for real quotes. |
| `SEND247_PUBLIC_API_KEY` | Sent as the `x-clickdrop-api-key` header to the Send247 pricing API when set. |
| `SHOP_ADDITIONAL_ITEM_DELIVERY_FEE_PENCE` | Surcharge (pence) per extra item after the first. Default 500. |

### Dev bypasses (never set in production)
| Var | Meaning |
|---|---|
| `SHOP_SKIP_AVAILABILITY_CHECK` | `true` trusts catalogue prices and skips the live availability check. |
| `SHOP_SKIP_VERIFICATION` | `true` skips quote/basket re-verification + address geocoding (straight cart→pay). |

### Notifications / integrations (optional)
| Var | Meaning |
|---|---|
| `SHOP_OPERATIONS_WEBHOOK_URL` | Webhook POSTed on order status changes (internal ops alerts). |
| `RESEND_API_KEY` | Resend key for order emails. |
| `RESEND_FROM_EMAIL` | From-address for Resend emails. |
| `RETAILER_API_TOKEN` | Example token referenced by an `http-json` store's `authTokenEnv`. |

---

## 6. Commands

```bash
npm install
npm run dev            # local dev server
npm test               # vitest (unit)
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
npm run build          # next build
npm run db:migrate     # apply Postgres schema (needs DATABASE_URL)
npm run check:production  # fails while env/catalogue placeholders remain
npm run catalog:generate  # regenerate catalog.json
```

---

## 7. Security & ops notes
- Both quote and source tokens are HMAC-signed and time-boxed; never trust client-supplied prices.
- The built-in rate limiter (`rate-limit.ts`) is **per runtime instance** — add real rate limiting / bot protection at the CDN/edge.
- Orders persist to Postgres when `DATABASE_URL` is set, else in-memory (dev only).
- SerpApi + Gemini calls cost money per request; the fallbacks add calls only on the failure path. Grounding retries once.

---

## 8. Known limitations & deferred work
- **Live stock isn't guaranteed.** Google Shopping/Maps confirm a retailer + branch exist and listed the item; they don't prove the branch has it in hand right now. The courier confirms at pickup.
- **Sourced-retailer selection ignores price/distance.** It prefers the pasted retailer when valid, else Gemini's top match, then branch findability — never lowest price or nearest branch. A cheaper valid pickup retailer (e.g. Currys vs Smyths for a PS5 Pro) is kept only as a fallback.
- **Deferred (agreed with owner):**
  1. Show pickup alternatives and let the customer choose (toggleable).
  2. Nearest-branch-first constrained to complete the order within **2h45m** — blocked because the Send247 pricing API returns no ETA; enforcement approach (distance proxy / time estimate / real routing API) undecided.
- Argos-type retailers block server-side reads (403) regardless of User-Agent; identity relies on Gemini grounding (or the optional scraper).

---

## 9. Recent commit history (context)
```
dc46370 Verify walk-in retailers via Google Maps; harden blocked-link resolver
aadbb17 Source a pickup-store alternative when a link is online-only
7d30a97 Source blocked links and give sourced items detail pages
7b3862d Improve store sourcing and checkout UI          (Codex)
2a3ddb9 Build sourced shopping checkout flow             (Codex)
```
