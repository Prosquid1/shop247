# Send247 Store — Business Handover

A plain-language overview for owners and operators. The engineering detail is in [HANDOVER-TECH.md](HANDOVER-TECH.md).

---

## 1. The idea in one line
A London storefront where customers buy a product — from our curated list, by **searching for anything**, or by **pasting any product link** — and a Send247 courier collects it from a real shop and delivers it in about **2 hours**. We hold **no stock**.

## 2. How it works for the customer
1. They browse our products, **search for anything** (e.g. "air fryer"), **or** paste a link to something they want (e.g. an Argos, Currys, PlayStation, or grocery product page).
2. **Search** shows a page of real products we can source for them from walk-in shops — even things not in our catalogue — each ready to add to the basket. A **pasted link** finds a real shop that sells that exact item and can be walked into.
3. They enter their London delivery postcode and pick their address.
4. They see one total: **the goods + the Send247 delivery fee**.
5. They pay by card (Stripe). A courier then buys the item in-store and delivers it.

The customer never needs to know which shop we use — only that it's in stock, the total price, and that it's fast.

## 3. How the "paste a link" magic works (in business terms)
When a customer pastes a link, the system:
- Reads the page to understand the product.
- If the retailer **blocks us** (some sites do, e.g. Argos) or the link has no product name, it uses **Google search (via AI)** to identify the exact product anyway.
- Searches Google Shopping for that product across real retailers.
- Uses AI to confirm it's the **same product, new, from a shop we can physically collect from**.
- If the pasted shop **is** a walk-in retailer we can use, we source from **that** shop (an Argos link stays with Argos).
- If the pasted shop is **online-only** (e.g. PlayStation Direct), it finds a **walk-in alternative** for the same product (e.g. Smyths, Currys, Argos).
- For **specialist shops** not in our main list (e.g. African/Caribbean grocers), it checks **Google Maps** to confirm the retailer really has a London store before accepting it.

The product page shows a clean name, a short description, **real product specs** (e.g. size, weight, capacity), and the price. Customer-facing text never names the shop it's bought from — the sourcing shop is operational detail.

If none of that yields a genuine walk-in option, the customer gets a **clear, specific reason** (e.g. "only sold refurbished", "only from online-only retailers", "couldn't identify the product from the link") instead of a vague failure.

## 4. How the business makes money
1. **Product margin** — sell at retailer cost plus a markup.
2. **Delivery margin** — the Send247 delivery cost is built into the total.
3. **Service/convenience fee** — can be added later once pricing is validated.
4. **Category partnerships** — feature retailer-backed or high-margin categories later.

## 5. What's automated vs. still manual
- **Automated:** product identification, finding a real shop, live-ish price, delivery pricing, payment, and the customer-facing "order confirmed" flow.
- **Still human/operational:** after payment, a courier confirms the item is actually on the shelf, buys it, and delivers. If something is out of stock in person, ops handles the exception.
- **Closed shops are blocked automatically.** We read each store's real opening hours live from Google (not a fixed rule) and prefer an open branch; if the only pickup shop is shut, the customer can't check out and is told when it reopens — so nobody pays for something we can't collect tonight.
- **Consent before payment.** The customer must tick a box confirming how it works (best-effort same-day, in-store stock, London-only, goods+delivery total, not a refundable pre-order). That agreement — its exact wording and timestamp — is stored on the Stripe payment, so if a charge is disputed we can show they were told.

## 6. Honest limitations to know
- **Stock isn't guaranteed in real time.** We confirm a shop *sells* the item and *has a branch nearby* — not that that branch has one on the shelf this minute. The courier confirms at pickup, so an occasional substitution/refund can happen.
- **Cheapest shop isn't always chosen.** Today the system picks the most confident exact-match retailer, not the lowest price. (A planned feature will let customers choose between valid shops.)
- **Delivery-time guarantee is not yet enforced.** The promise shown is "2 hours"; a stricter "complete within 2h 45m" rule is planned but needs a delivery time/ETA feed we don't have yet.
- **Some retailers block automated reads.** We handle the common ones with AI identification; an optional paid scraping service can widen coverage if needed.

## 7. Planned next steps (agreed, not yet built)
1. **Let customers choose the shop** when several valid pickup options exist (with an on/off switch).
2. **Nearest-branch-first, within a 2h 45m window** — pick the branch we can realistically fulfil in time. Needs a delivery-time source to enforce properly.

## 8. What the business needs to run it
- Accounts/keys for: **Stripe** (payments), **SerpApi** (Google Shopping + Maps), **Google Gemini** (AI, with Google Search grounding enabled), and the **Send247 courier pricing API**. Optional: Postgres (order history), Resend (emails), a scraping provider.
- These are configured by the tech team via environment settings (documented in the tech handover).

## 9. Compliance & risk
- Prefer **approved retailer data/agreements**; avoid brittle or unauthorised page-scraping at scale.
- Prices and stock are checked before the customer pays, but treat same-day fulfilment as **best-effort** and keep a clear refund/substitution policy.
- Delivery is limited to the **London** area.
