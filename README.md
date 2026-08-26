# Send247 Store

A curated London storefront for products discovered from current London availability and delivered by Send247. Customers see live stock, current price and **Delivered in 2 hours**; retailer sourcing remains private operational data.

For the fuller business and technical explanation, see [docs/app-overview.md](docs/app-overview.md).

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
2. The AI inventory provider uses Anthropic web search to find current London availability for each product.
3. `/api/shop/quote` checks stock and price, obtains Send247 delivery pricing and signs a two-minute quote.
4. `/api/shop/checkout` verifies the quote, basket, live price, stock and London address before creating a Stripe Checkout Session.
5. Stripe collects the goods plus delivery payment.
6. Stripe redirects back to `/` with `checkout=success` or `checkout=cancelled`.
7. The storefront clears the basket and shows a payment confirmation after success.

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

1. Replace every `replace-with-*` package category ID in the catalogue.
2. Configure Anthropic, Google Geocoding, Stripe and Send247 pricing credentials in Vercel.
3. Configure direct retailer availability adapters later if AI search is not enough for a category.
4. Configure PostgreSQL if order persistence is enabled later, run `npm run db:migrate`, and retain database backups.
5. Configure operations/email notifications if the team wants internal order alerts.
6. Run `npm run check:production`, `npm test`, `npm run lint`, `npm run typecheck` and `npm run build`.
7. Put global API rate limiting and bot protection at the CDN or hosting edge; the built-in limiter is per runtime instance.

`npm run check:production` intentionally fails while credentials or catalogue source values are placeholders.
