# Production setup checklist

This checklist is intended to make the production environment switch configuration-only. The application code and database migrations already contain the integrations; the remaining values come from your own accounts and products.

## 1. Supabase and application URL

Set these in the Vercel project:

- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
- SUPABASE_SECRET_KEY — server-only secret key
- NEXT_PUBLIC_APP_URL — canonical HTTPS production URL, e.g. your final custom domain

Do not put the Supabase secret key in a NEXT_PUBLIC_* variable.

## 2. Public business and support information

- LEGAL_ENTITY_NAME
- BUSINESS_ADDRESS
- SUPPORT_EMAIL

These values are displayed on Contact, Privacy, Terms, and Refund Policy pages. The health endpoint will not report launch readiness without them.

## 3. Waffo Pancake payments

Set server-only credentials:

- WAFFO_MERCHANT_ID
- WAFFO_PRIVATE_KEY
- Optional key-rotation overrides: WAFFO_WEBHOOK_TEST_PUBLIC_KEY, WAFFO_WEBHOOK_PROD_PUBLIC_KEY

Create three one-time USD products in Waffo and set the exact values:

| Package | Product ID | Price (cents) | Credits |
|---|---|---|---|
| Starter | WAFFO_PRODUCT_STARTER_ID | WAFFO_PRODUCT_STARTER_PRICE_CENTS | WAFFO_PRODUCT_STARTER_CREDITS |
| Growth | WAFFO_PRODUCT_GROWTH_ID | WAFFO_PRODUCT_GROWTH_PRICE_CENTS | WAFFO_PRODUCT_GROWTH_CREDITS |
| Scale | WAFFO_PRODUCT_SCALE_ID | WAFFO_PRODUCT_SCALE_PRICE_CENTS | WAFFO_PRODUCT_SCALE_CREDITS |

The price-in-cents variables must match each Waffo product's actual USD checkout price. The webhook also checks the local package code and product ID included in the signed order metadata.

Register a Raw HTTP webhook at:

https://YOUR_DOMAIN/api/webhooks/waffo

Subscribe to:
- order.completed
- refund.succeeded

The handler verifies the raw body signature, deduplicates by Waffo's eventType + eventId, checks actual charged/refunded amounts, currency, merchant order reference, and configured product identity.

## 4. AI field extraction provider

Set:

- DOCUMENT_AI_ENABLED=true
- DOCUMENT_AI_BASE_URL — HTTPS OpenAI-compatible API base URL, without the /chat/completions suffix
- DOCUMENT_AI_MODEL — model ID supporting JSON mode
- DOCUMENT_AI_API_KEY

The provider must support Chat Completions and response_format: { type: "json_object" }. Choose a model/provider whose retention, training, and data-processing terms are suitable for business documents.

## 5. Scanned PDF OCR provider

Set:

- DOCUMENT_OCR_ENABLED=true
- DOCUMENT_OCR_API_KEY
- DOCUMENT_OCR_BASE_URL=https://api.mistral.ai/v1/ocr
- DOCUMENT_OCR_MODEL=mistral-ocr-latest

The application only sends pages without selectable text to OCR. It splits each PDF into resumable chunks of at most 10 pages, preserves page numbering, and limits retries to three attempts per page.

## 6. Deployment and acceptance checks

After setting the environment variables, redeploy the Vercel production environment and open:

https://YOUR_DOMAIN/api/health

The response includes:
- checks.billingCredentials
- checks.creditPackages
- checks.extractionProviderEnabled
- checks.ocrEnabled
- checks.legalContactConfigured
- checks.launchReady

Before serving customers, test:
1. A selectable-text invoice, a scanned invoice, a purchase order, and a contract.
2. A multi-file batch and a batch that needs more than one processing request.
3. Source-page evidence, manual corrections, CSV, XLSX, and JSON exports.
4. Successful Waffo checkout and duplicate webhook delivery.
5. Partial refund, full refund, spent-credit refund debt, and a subsequent purchase that repays debt.
6. AI failure and retry exhaustion; verify only completed pages are charged.
7. Batch deletion; confirm PDFs and derived document data are removed.

## 7. Important operational limits

- 20 files per batch.
- 30 MB per PDF.
- 100 pages per PDF.
- 500 pages per batch.
- One AI credit per successfully completed page.
- OCR and selectable-text extraction do not consume BatchDoc credits, but the third-party OCR provider may charge separately.
- AI and OCR calls have bounded serverless timeouts. The Vercel project plan must permit the configured function duration.
- Processing is request-driven and resumable, not a permanently running queue worker.

Do not expose any server-only key in client-side code or browser variables.
