# Send247 Store

A curated London storefront for products discovered from current London availability and delivered by Send247. Customers see live stock, current price and **Delivered in 2 hours**; retailer sourcing remains private operational data.

For the fuller business and technical explanation, see [docs/app-overview.md](docs/app-overview.md).

**Handover docs:** [docs/HANDOVER-BUSINESS.md](docs/HANDOVER-BUSINESS.md) (owners/operators) and [docs/HANDOVER-TECH.md](docs/HANDOVER-TECH.md) (engineers — includes the full environment-variable reference).

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

The app uses in-memory orders only outside production. For a persistent local database, set `DATABASE_URL` and run:

```bash
npm run db:migrate
```

## Commerce flow

1. Product definitions are loaded from `src/server/shop/catalog/catalog.json`.
2. The AI inventory provider uses Gemini with Google Search grounding to find current London availability for each product, then resolves the nearest real branch of the winning retailer to the customer.
3. The customer enters their delivery postcode, then selects the exact delivery address from the same Send247 postcode lookup used by the book-a-courier flow.
4. `/api/shop/quote` checks stock and price, uses the resolved retailer branch as sender, obtains Send247 delivery pricing from the quote endpoint, and signs a two-minute quote.
5. `/api/shop/checkout` verifies the quote, basket, live price, stock and London address before creating a Stripe Checkout Session.
6. Stripe collects the goods plus delivery payment.
7. Stripe redirects back to `/` with `checkout=success` or `checkout=cancelled`.
8. The storefront clears the basket and shows a payment confirmation after success.

## Retailer availability adapters

`manual` is suitable for development only. Configure an approved retailer integration by changing a store to `http-json` and adding:

```json
{
  "adapter": "http-json",
  "availabilityEndpoint": "https://retailer-adapter.example/availability",
  "authTokenEnv": "RETAILER_API_TOKEN"
}
```

The endpoint receives `sku`, `postcode` and `branches` query parameters and must return:

```json
{
  "inStock": true,
  "pricePence": 22900,
  "branchId": "central-london"
}
```

Only approved APIs or commercial data agreements should be used. Do not rely on brittle retailer-page scraping without permission.

## Production checklist

1. Configure Gemini, Stripe and Send247 pricing/address credentials in Vercel.
2. Configure direct retailer availability adapters later if AI search is not enough for a category.
3. Configure PostgreSQL if order persistence is enabled later, run `npm run db:migrate`, and retain database backups.
4. Configure operations/email notifications if the team wants internal order alerts.
5. Run `npm run check:production`, `npm test`, `npm run lint`, `npm run typecheck` and `npm run build`.
6. Put global API rate limiting and bot protection at the CDN or hosting edge; the built-in limiter is per runtime instance.

`npm run check:production` intentionally fails while credentials or catalogue source values are placeholders.
