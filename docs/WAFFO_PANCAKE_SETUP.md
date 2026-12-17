# Waffo Pancake integration

BatchDoc AI uses the official `@waffo/pancake-ts` SDK and authenticated hosted checkout.

## Waffo dashboard setup

1. Create or open the BatchDoc AI store in Waffo Pancake.
2. Create three one-time products for credit packages: Starter, Growth, and Scale.
3. Copy each product ID (format `PROD_...`) and set its USD price.
4. Create a TEST API key first. Copy the Merchant ID and private key from the Waffo developer settings.
5. Add a Raw HTTP webhook pointing to `https://YOUR_DOMAIN/api/webhooks/waffo`.
6. Subscribe to both `order.completed` and `refund.succeeded`. The endpoint verifies the raw body and `x-waffo-signature` header with Waffo's official SDK.
7. Checkout sends `orderMerchantExternalId` and order metadata containing the exact BatchDoc product ID and package code. The signed webhook must echo these values for database verification.
8. Deduplicate on Waffo's documented `eventType + eventId` pair, not the shared entity `id`.
9. Test successful checkout, duplicate delivery, partial refund, full refund, amount mismatch, and missing amount in Waffo's test environment before switching merchant credentials to production.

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
- Only a verified `order.completed` webhook calls the server-only `fulfill_pancake_order` database function. A verified `refund.succeeded` webhook calls `refund_pancake_order`.
- The database function locks the order, records the event, credits the user's account, writes one ledger entry, and marks the order paid in one transaction.
- Duplicate webhook deliveries are idempotent using Waffo's `eventType + eventId`. Partial refunds reverse credits proportionally; if credits have already been spent, the account records debt and future purchases repay it first.
- Webhook payload storage is minimized to payment reconciliation fields.
- Use Waffo TEST credentials until sandbox checkout and webhook delivery are verified. Never paste private keys into chat or commit them to Git.

## Production environment switch

After approval, replace the TEST merchant credentials with production credentials and configure the live product IDs, prices, and credit quantities. No further payment-code rewrite is intended for this environment switch. Optional webhook public-key overrides are `WAFFO_WEBHOOK_TEST_PUBLIC_KEY` and `WAFFO_WEBHOOK_PROD_PUBLIC_KEY`; the official SDK also includes default platform keys.


## Manual reconciliation

If Waffo omits a charged/refunded amount, sends an unsupported currency, or reports an order/product mismatch, the webhook acknowledges the signed event only after recording it in `payment_reconciliation_issues`. No credits are granted or reversed for these events. Inspect unresolved rows (`resolved_at is null`) and reconcile them against Waffo's merchant dashboard before marking them resolved. The issue log stores only allowlisted transaction fields and no buyer email or document content.

- Signature timestamp tolerance is extended to seven days because Waffo retries retain the original signed timestamp. Durable idempotency uses the signed eventType + eventId key, so replayed deliveries cannot double-credit or double-reverse credits.

- Partial refund credit reversals round down to whole credits so a small partial refund cannot remove a disproportionate whole credit; a full refund always reverses the complete package credit quantity.
