# Waffo Pancake integration

BatchDoc AI uses the official `@waffo/pancake-ts` SDK and authenticated hosted checkout.

## Waffo dashboard setup

1. Create or open the BatchDoc AI store in Waffo Pancake.
2. Create three one-time products for credit packages: Starter, Growth, and Scale.
3. Copy each product ID (format `PROD_...`) and set its USD price.
4. Create a TEST API key first. Copy the Merchant ID and private key from the Waffo developer settings.
5. Add a Raw HTTP webhook pointing to `https://YOUR_DOMAIN/api/webhooks/waffo`.
6. Subscribe to `order.completed`. The endpoint verifies the `x-waffo-signature` header against Waffo's published webhook keys.
7. Complete a sandbox payment and confirm the matching account's balance changes exactly once.
8. Only after the live website, support/contact details, and test flow are ready should the store be submitted for Waffo review. Switch to production credentials after approval.

## Server environment variables

Set these in Vercel as server-only variables (never use the `NEXT_PUBLIC_` prefix):

- `SUPABASE_SECRET_KEY`
- `WAFFO_MERCHANT_ID`
- `WAFFO_PRIVATE_KEY`
- `WAFFO_PRODUCT_STARTER_ID`, `WAFFO_PRODUCT_STARTER_PRICE_CENTS`, `WAFFO_PRODUCT_STARTER_CREDITS`
- `WAFFO_PRODUCT_GROWTH_ID`, `WAFFO_PRODUCT_GROWTH_PRICE_CENTS`, `WAFFO_PRODUCT_GROWTH_CREDITS`
- `WAFFO_PRODUCT_SCALE_ID`, `WAFFO_PRODUCT_SCALE_PRICE_CENTS`, `WAFFO_PRODUCT_SCALE_CREDITS`

The configured price (in cents) must match the product's USD price in Waffo. Credits and prices are not hard-coded into browser code.

## Payment safety

- Checkout requires a signed-in BatchDoc AI user. The local payment order is created server-side and its UUID is passed as Waffo's `orderMerchantExternalId`.
- The browser return page never grants credits.
- Only a verified `order.completed` webhook calls the server-only `fulfill_pancake_order` database function.
- The database function locks the order, records the event, credits the user's account, writes one ledger entry, and marks the order paid in one transaction.
- Duplicate webhook deliveries are idempotent. Repeated notifications cannot grant credits twice.
- Webhook payload storage is minimized to payment reconciliation fields.
- Use Waffo TEST credentials until sandbox checkout and webhook delivery are verified. Never paste private keys into chat or commit them to Git.

## Important product dependency

Payment integration does not enable AI/OCR extraction. Do not sell credits for automated extraction until a real provider, scanned-PDF/OCR strategy, per-page unit economics, data-processing disclosures, and production worker are implemented and tested.
