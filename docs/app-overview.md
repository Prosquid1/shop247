# Store Send247 App Overview

Store Send247 is a curated London storefront for impulse purchases that can be delivered by Send247 in roughly two hours. The customer sees a simple ecommerce experience: choose products, enter a London delivery postcode, review goods plus delivery, then pay through Stripe.

The important operating principle is that Store Send247 does not need to own the inventory. Products are selected from configured retailer sources, and the app checks availability and current price before the customer pays.

## Business Model

The app is designed around same-day convenience, not warehouse ownership.

Customers buy from a curated catalogue of products that are likely to be wanted quickly: tech accessories, beauty items, gifts, essentials, and other high-intent products. The customer does not need to know which retailer branch will be used. They only need to know whether the product is in stock, what the final total is, and that delivery is fast.

Store Send247 can make money in a few ways:

1. Product margin: sell at retailer cost plus a markup.
2. Delivery margin: include the Send247 delivery cost in the checkout total.
3. Service fee later: add a convenience, handling, or priority fee once pricing is validated.
4. Category partnerships later: feature retailer-backed or high-margin categories.

The current customer promise shown in the app is `Delivered in 2 hours`. The checkout total combines the item cost and the Send247 delivery fee.

## Customer Journey

1. The customer lands on `/` and browses curated products.
2. They add an item from the listing page or a product detail page.
3. The cart drawer opens and asks for a delivery postcode.
4. The app silently checks product availability and price for the basket.
5. The app requests delivery pricing from Send247, using the real retailer branch nearest the customer as pickup and the customer postcode as drop-off — the store owns no inventory, so the courier collects from wherever the item was actually sourced.
6. The customer sees a quote with item total, delivery total, and final total.
7. The customer enters contact details and selects the exact delivery address from the Send247 postcode-address dropdown.
8. The app creates a Stripe Checkout Session.
9. Stripe takes payment for the goods plus delivery.
10. Stripe redirects back to `/?checkout=success&session_id=...`.
11. The app clears the basket and shows a payment confirmation panel.

If checkout is cancelled, Stripe redirects back to `/?checkout=cancelled`, and the app keeps the basket intact.

## Current Success UI

After a successful Stripe redirect, the cart drawer opens with a confirmation state:

1. Payment confirmed.
2. Your order is in motion.
3. Delivery promise: `Delivered in 2 hours`.
4. Product confirmation: handled by Send247.
5. Payment: securely processed.
6. Next steps explaining product confirmation, courier assignment, and support.
7. Contact support and continue shopping actions.

This lives in `src/components/Storefront.tsx` and is controlled by the `checkoutComplete` state.

## Product And Store Data

Catalogue data lives in:

```text
src/server/shop/catalog/catalog.json
```

Each product contains public customer-facing fields such as name, slug, category, description, image, default price, package size, and package category.

The catalogue is intentionally product-only. It no longer needs to hardcode retailer stores or product sources. Runtime inventory discovery decides where the item can be bought in London.

Legacy `stores` and `sources` are still supported by the schema so older catalogue entries can keep working, but the preferred path is now product-only catalogue data plus AI inventory discovery.

## Availability Flow

Availability is handled by:

```text
src/server/shop/availability.ts
src/server/shop/providers/gemini-search.ts
src/server/shop/providers/manual.ts
src/server/shop/providers/http-json.ts
src/app/api/shop/availability/route.ts
```

The browser calls `/api/shop/availability` when basket items need refreshing. The API returns only public product and availability data.

When `SHOP_AI_INVENTORY_ENABLED=true`, or when a product has no configured legacy source, the server asks Gemini with Google Search grounding to search current web results for London availability. The AI provider returns a structured inventory result that includes current stock confidence, GBP price, product URL, product image, retailer name, pickup branch, and evidence.

The browser never receives private sourcing details. It only receives:

1. `inStock`
2. `pricePence`
3. `deliveryFeePence`
4. `totalPence`
5. `deliveryPromise`
6. `checkedAt`
7. `expiresAt`

The internal source used for fulfilment remains private on the server and is carried into checkout metadata for operations. The customer sees stock and price only, while operations receives the retailer sourcing details, including the resolved pickup branch, after payment.

When a postcode is available, the AI provider also resolves the nearest real branch of the winning retailer (via a SerpApi Google Maps lookup biased to the customer's coordinates) so delivery pricing has a genuine pickup address rather than a placeholder.

Gemini search grounding should be treated as a discovery layer, not a guaranteed retailer stock contract. For high-volume production use, direct retailer APIs or approved affiliate/commerce feeds are still preferable.

## Quote Flow

Quotes are handled by:

```text
src/server/shop/quote.ts
src/server/shop/pricing.ts
src/app/api/shop/quote/route.ts
```

The cart sends the current postcode and basket items to `/api/shop/quote`. The server:

1. Validates the request with Zod.
2. Checks every item for current availability.
3. Rejects the quote if any item is out of stock.
4. Uses the resolved retailer branch (nearest to the customer) as the pickup side of the Send247 delivery quote.
5. Uses the customer-entered postcode as the recipient side of the Send247 delivery quote.
4. Calculates the product total.
5. Calculates the Send247 delivery fee.
6. Creates a short-lived quote snapshot.
7. Signs the quote with `SHOP_QUOTE_SIGNING_SECRET`.

The quote currently expires after two minutes. This protects the app from stale prices and stale delivery fees.

## Delivery Pricing

Delivery pricing is handled by:

```text
src/server/shop/pricing.ts
```

The app always calls the Send247 calculate-price endpoint using the real retailer branch nearest the customer as sender and the recipient's coordinates as drop-off — there is no catalogue-fee fallback. `SEND247_BOT_API_URL` must be set, or delivery pricing throws.

Items are grouped by resolved pickup branch so delivery pricing can account for multiple pickups when a basket sources items from different retailers/branches.

## Address Verification

Address checks are handled by:

```text
src/server/shop/address.ts
src/server/shop/security.ts
```

The app normalizes postcodes and currently restricts delivery to London postcodes. Address verification and geocoding use the same Send247 `search-postcode` endpoint as the delivery address dropdown (`SEND247_BOT_API_URL`) — there is no Google Maps dependency.

## Stripe Checkout

Checkout is handled by:

```text
src/app/api/shop/checkout/route.ts
```

Before creating a Stripe Checkout Session, the server revalidates:

1. The quote token is valid and not expired.
2. The delivery postcode still matches the quote.
3. The basket still matches the quoted basket.
4. The delivery address is valid.
5. The products are still in stock.
6. The current product prices match the quote.
7. The current delivery fee still matches the quote.

Stripe line items include:

1. One line per product in the basket.
2. One `Send247 delivery` line item.

Stripe metadata includes:

1. Checkout ID.
2. Quote ID.
3. Customer name.
4. Customer phone.
5. Delivery postcode.
6. Product total.
7. Delivery fee.
8. Final total.
9. Chunked item/source metadata.
10. Chunked delivery metadata.

This means operations can reconstruct what needs to be bought, where it is expected to be sourced from, and where it needs to be delivered after payment.

## Frontend Structure

Main storefront UI:

```text
src/components/Storefront.tsx
src/components/ProductDetail.tsx
src/components/Header.tsx
src/components/CartButton.tsx
src/components/CollectionPage.tsx
src/app/globals.css
```

Routes:

```text
src/app/page.tsx
src/app/shop/page.tsx
src/app/shop/[slug]/page.tsx
src/app/shop/category/[category]/page.tsx
src/app/shop/london/page.tsx
src/app/shop/london/[area]/page.tsx
```

The base route `/` is the main storefront. `/shop` is still present as a compatible route.

## Environment Variables

Required for real production checkout:

```text
NEXT_PUBLIC_SITE_URL
SHOP_QUOTE_SIGNING_SECRET
STRIPE_SECRET_KEY
GEMINI_API_KEY
SHOP_AI_INVENTORY_ENABLED
SEND247_BOT_API_URL
SEND247_PUBLIC_API_KEY
```

Optional or future-facing:

```text
GEMINI_MODEL
DATABASE_URL
DATABASE_SSL
SHOP_OPERATIONS_WEBHOOK_URL
RESEND_API_KEY
RESEND_FROM_EMAIL
RETAILER_API_TOKEN
```

Secrets should be configured in Vercel project environment variables. Vercel warns when a local `.env` file is included during deploy, so production should rely on the Vercel environment, not checked-in or uploaded local secrets.

## Operational Notes

After a successful payment, the app currently confirms payment in the UI and stores the fulfilment details in Stripe metadata. A future production version should add an explicit order persistence layer or webhook-driven operations flow.

Recommended next operational steps:

1. Add a Stripe webhook for `checkout.session.completed`.
2. Persist paid orders to a database.
3. Notify operations when payment is successful.
4. Create or schedule the Send247 delivery request automatically.
5. Add an admin screen for paid orders, sourcing, and courier status.
6. Replace any catalogue placeholders with approved retailer integrations.

## Known Limits

1. The current source-store checks depend on the configured catalogue adapters.
2. Address verification and live delivery pricing both require working Send247 API credentials.
3. The app does not currently own inventory or reserve stock before payment.
4. The app does not yet persist paid orders outside Stripe metadata.
5. Some third-party product image URLs can fail if the retailer blocks hotlinking or changes image paths.

## Verification Commands

Run these before deploy:

```bash
npm run lint
npm run typecheck
npm run build
```

Production readiness check:

```bash
npm run check:production
```

`check:production` is expected to fail while placeholder credentials or placeholder catalogue source data remain.
