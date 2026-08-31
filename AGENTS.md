<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Project context: Send247 Store

Curated London storefront. Customers buy a **catalogue product** or **paste any UK product link**; a Send247 courier collects the item from a real shop and delivers in ~2h. The store holds **no stock** — checkout's pickup point is the real branch of whatever retailer the item was sourced from.

Full detail: [docs/HANDOVER-TECH.md](docs/HANDOVER-TECH.md) (engineers + full env reference), [docs/HANDOVER-BUSINESS.md](docs/HANDOVER-BUSINESS.md) (owners), [docs/app-overview.md](docs/app-overview.md).

**Stack:** Next.js App Router + React 19, TS, `@google/genai` (Gemini), SerpApi (Google Shopping + Google Maps), Stripe, Postgres (`pg`, optional; in-memory orders in dev), Resend (optional). Deploys on Vercel.

**Two product paths**
1. Catalogue — `src/server/shop/catalog/catalog.json`; availability via `manual`/`http-json` adapters or Gemini inventory (`SHOP_AI_INVENTORY_ENABLED`).
2. Link-sourced — `src/server/shop/source-link.ts`. Pipeline: read page (extract title/`siteName`/description) → if blocked/opaque, **Gemini + Google Search grounding** identifies the product (retries once) → **Google Shopping** candidates → **Gemini** validates same-product + pickup → **online-only fallback** (pickup-biased re-search) → **Maps-verified fallback** (accept specialist walk-in retailers Google Maps confirms have a real London branch, strict brand match). `preferSubmittedRetailerCandidate` then promotes the **pasted retailer** to primary if it's itself a valid same-product walk-in candidate (so an Argos link sources from Argos, not a default like Smyths). Emits a signed 30-min `sourceToken` (primary + ≤4 fallback retailers) plus real product `specs`. Sourced items aren't in the catalogue; the client stores them in `localStorage` (`src/lib/shop/sourced.ts`) so `/shop/sourced/[slug]` can render a detail page (with a Specifications table).

**Customer-facing copy** (`source-link.ts`): the name/summary/description are stripped of any retailer/seller name (`stripRetailerMentions`, and Gemini is told not to name shops) so the blurb never contradicts or leaks the pickup store; the displayed `sourceLabel` is tidied (`tidyRetailerName` — drops "online", domain suffixes, "- X Seller"), while the **raw** retailer name is kept for Maps branch lookups.

**Keyword search (beyond inventory):** the storefront search box filters the catalogue live while typing, and **submitting** navigates to `/shop/search?q=` — a page that calls `/api/shop/search` → `sourceProductsFromQuery` (Google Shopping candidates → Gemini keeps genuine, new, walk-in-purchasable products → a *list* of addable sourced products, each with its own token; Maps/branch/hours checks defer to quote/checkout). Results are remembered in localStorage so their `/shop/sourced/[slug]` detail pages and add-to-basket work.

**Store opening hours:** at availability/quote time the branch lookup reads each store's live Google Maps `open_state` (`isBranchOpenNow`, never hardcoded). A closed store can't be walked into, so the code prefers an open branch and blocks checkout with the reopen time if the only option is closed (`SHOP_STORE_HOURS_CHECK`, default on; unknown hours fail open). **Checkout consent:** a mandatory checkbox above Pay gates checkout, and the accepted terms (version + text + timestamp) are recorded in the Stripe session **and payment-intent metadata** for dispute defence — text/version live in `CHECKOUT_CONSENT_TEXT`/`CHECKOUT_CONSENT_VERSION` in `Storefront.tsx`.

**Quote → checkout:** `/api/shop/quote` re-checks stock/price, resolves the branch as sender, gets Send247 delivery price, signs a 2-min quote → `/api/shop/checkout` re-verifies then creates a Stripe session. Tokens are HMAC-signed (`security.ts`): quote uses `SHOP_QUOTE_SIGNING_SECRET`, sourced uses `SHOP_SOURCE_SIGNING_SECRET`.

**Gotchas**
- Some retailers (e.g. Argos) return **403** to server-side reads regardless of User-Agent — identity then relies on Gemini grounding, the optional headless-browser fetch (`SHOP_BROWSER_FETCH_ENABLED`), or the off-by-default scraper `SHOP_SCRAPER_ENABLED`.
- Page fetch (`fetchProductHtml` in `source-link.ts`) tries in order: plain `fetch` → headless Chromium (Playwright, `SHOP_BROWSER_FETCH_ENABLED=true`, needs a Chromium-capable host — not Vercel serverless — and `npx playwright install chromium`) → scraper proxy. Both fallbacks are off by default. The Playwright context is a shared **persistent** profile (`SHOP_BROWSER_PROFILE_DIR`, default under the OS temp dir) so Cloudflare / bot-management clearance cookies survive restarts and aren't re-challenged every fetch; one process per profile dir (Chromium locks it). `SHOP_BROWSER_FETCH_HEADLESS=false` runs it headed for debugging.
- Sourcing fallbacks are env-toggled, default **on** except the browser fetch and scraper: `SHOP_GEMINI_URL_RESOLVER`, `SHOP_PICKUP_FALLBACK_SEARCH`, `SHOP_MAPS_PICKUP_VERIFICATION`.
- Never trust client-supplied prices; the built-in rate limiter is per-instance (add edge rate limiting).
- Dev bypasses (never in prod): `SHOP_SKIP_AVAILABILITY_CHECK`, `SHOP_SKIP_VERIFICATION`.
- `GEMINI_MODEL` defaults to `gemini-3.6-flash`; Gemini key needs **Google Search grounding** enabled.
- Prod deploy requires (via `scripts/check-production.mjs`): `NEXT_PUBLIC_SITE_URL`, `DATABASE_URL`, `SHOP_QUOTE_SIGNING_SECRET`, `STRIPE_SECRET_KEY`, `SERPAPI_API_KEY`, `GEMINI_API_KEY`, `SEND247_BOT_API_URL`. `SEND247_PUBLIC_API_KEY` is optional (sent as `x-clickdrop-api-key` only when set).

**Commands:** `npm run dev | test | typecheck | lint | build | db:migrate | check:production | catalog:generate`. Run `typecheck` + `test` before committing.

**Deferred (agreed, not built):** (1) show pickup alternatives and let the customer choose (toggleable); (2) nearest-branch-first constrained to a **2h45m** fulfilment window — blocked because the Send247 pricing API returns no ETA. Build on `retailerHasLondonPresence` / `queryNearestBranch` in `providers/gemini-search.ts`.
