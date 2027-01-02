# Production setup checklist

This checklist is intended to make the production environment switch configuration-only. The application code and database migrations already contain the integrations; the remaining values come from your own accounts and products.

## 1. Supabase and application URL

Set these in the Vercel project:

- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
- SUPABASE_SECRET_KEY — server-only secret key
- NEXT_PUBLIC_APP_URL — canonical HTTPS production URL, e.g. your final custom domain

Do not put the Supabase secret key in a NEXT_PUBLIC_* variable.

## 2. Email delivery with Resend (Supabase Auth SMTP)

The application's sign-in magic links, email verification, and password reset emails are sent by Supabase Auth. Configure Resend as the custom SMTP provider in Supabase Dashboard:

1. In Resend, verify your sending domain (add the DNS records Resend shows, including SPF/DKIM) and create an API key.
2. In Supabase Dashboard, open Project Settings → Authentication → Emails → SMTP Settings and enable Custom SMTP:
   - Host: `smtp.resend.com`
   - Port: `465` (SSL) or `587` (STARTTLS)
   - Username: `resend`
   - Password: the Resend API key (`re_...`)
   - Sender email: an address on your verified domain, for example `no-reply@yourdomain.com`
   - Sender name: `BatchDoc AI`
3. In Authentication → URL Configuration, set the Site URL to your production URL and add redirect URLs:
   - `https://YOUR_DOMAIN/auth/callback`
   - `http://localhost:3000/auth/callback` for local development
4. Send a test magic link from `/login` and check Resend → Emails for delivery status and Supabase Auth logs for errors.

No Resend key is stored in the application environment; it is only entered into Supabase Auth SMTP settings.

## 3. Public business and support information

- LEGAL_ENTITY_NAME
- BUSINESS_ADDRESS
- SUPPORT_EMAIL

These values are displayed on Contact, Privacy, Terms, and Refund Policy pages. The health endpoint will not report launch readiness without them.

## 4. Waffo Pancake payments (only when paid launch is enabled; disabled for now)

Paid checkout is off by default. While `BATCHDOC_PAID_LAUNCH_ENABLED` is not `true`, BatchDoc AI runs as a free beta: `/api/billing/checkout` returns HTTP 410 and the pricing page advertises only the daily 10 free AI-processed pages per account. Payments remain disabled until traffic grows; the Waffo integration and database credit functions stay in place for future launch. Enable payments only after all of the following are configured and tested.

Set `BATCHDOC_PAID_LAUNCH_ENABLED=true` in addition to the server-only Waffo credentials:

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

## 5. AI field extraction provider

Set:

- DOCUMENT_AI_ENABLED=true
- DOCUMENT_AI_BASE_URL — HTTPS OpenAI-compatible API base URL, without the /chat/completions suffix
- DOCUMENT_AI_MODEL — model ID supporting JSON mode
- DOCUMENT_AI_API_KEY

The provider must support Chat Completions and response_format: { type: "json_object" }. Choose a model/provider whose retention, training, and data-processing terms are suitable for business documents.

## 6. Scanned PDF OCR provider (Qwen3.5-OCR)

Set these server-only variables:

- DOCUMENT_OCR_ENABLED=true
- DOCUMENT_OCR_API_KEY
- DOCUMENT_OCR_BASE_URL=https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1
- DOCUMENT_OCR_MODEL=qwen3.5-ocr

Use the OpenAI-compatible base URL for the Alibaba Cloud Model Studio workspace and region that owns the API key. The adapter calls the Chat Completions endpoint: it appends `/chat/completions` unless the configured URL already ends with it. HTTPS is required.

Only pages without selectable text are sent for OCR. For each request the application renders the missing page to a temporary PNG, stores it in the private Supabase bucket, and sends a five-minute read-only signed image URL to the provider as an `image_url` content part. OCR output is mapped back to the corresponding original page. Temporary PNGs are deleted after the request, and each page is limited to three provider attempts. OCR does not consume BatchDoc credits or the free AI page allowance, although the OCR provider may charge separately.

Use synthetic or otherwise authorized documents for testing. Review the provider's data retention, training, region, and contractual terms before sending confidential business documents.

## 7. 30-day document retention cleanup

Uploaded PDFs and derived document data are automatically deleted in batches after 30 days. The cleanup endpoint is `GET /api/cron/cleanup`, scheduled daily at 03:00 UTC by the `vercel.json` cron configuration.

Set `CRON_SECRET` in Vercel Production to a long random value. Vercel Cron sends it automatically as `Authorization: Bearer $CRON_SECRET`. The endpoint returns 503 if `CRON_SECRET` is missing and 401 for incorrect credentials. You can also trigger it manually:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR_DOMAIN/api/cron/cleanup
```

Each run processes up to 25 expired batches (private PDFs, temporary OCR images, page text, extraction results, and job records); if you have more expired batches, run the endpoint more often or increase `DELETE_BATCH_SIZE`. Access does not expose any document data.

## 8. Trust pages, self-serve deletion, and SEO/GEO

The public trust and discovery pages are code-driven and require no extra environment variables beyond `NEXT_PUBLIC_APP_URL` and the legal contact values:

- `/security` — security and trust overview (private storage, RLS, signed links, processing transparency, retention, deletion controls, responsible disclosure).
- `/dpa` — Data Processing Agreement template with processing details, subprocessor categories, breach notification, deletion, and transfer terms. Business customers can request a countersigned copy and current subprocessor list via `SUPPORT_EMAIL`.
- `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/og-image.png` — crawler rules, sitemap including all public pages, an LLM-readable site summary, and the social preview image.
- `/` includes Organization, WebSite, SoftwareApplication, and FAQPage JSON-LD matching the visible FAQ content.
- Private pages (`/dashboard`, batch workspace, `/billing/*`, `/login`) are marked `noindex`; robots also disallows `/dashboard`, `/api`, `/auth`, and `/billing`.
- Security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS) are configured in `next.config.ts`.

Self-serve data deletion is in the dashboard under **Your data & account**:

- `DELETE /api/account/documents` removes all of the signed-in user's batches, private PDFs, OCR temporary objects, page text, extractions, line items, and review data while keeping the account and credit balance.
- `DELETE /api/account` removes all private storage objects for the user and deletes the Supabase Auth user, which cascades profiles, credit records, payment orders, and document records. Limited payment event/reconciliation logs may remain with their user link removed where required for financial or security records.
- Both endpoints require a signed-in session and a JSON body `{ "confirm": "DELETE" }`, acquire the same deletion locks as the per-batch delete route, and return HTTP 409 if a batch is actively processing, finalizing, or running OCR.
- Both endpoints require `SUPABASE_SECRET_KEY` (the server-only admin client). The account deletion endpoint signs out the local session after deleting the Auth user.

Canonical URLs, Open Graph URLs, the sitemap, robots.txt, and llms.txt use `NEXT_PUBLIC_APP_URL` when set (falling back to the Vercel production URL). Set `NEXT_PUBLIC_APP_URL` to the final `https://` custom domain before the production launch so search and social previews use the right host.

## 9. End-user launch behavior

- **Authentication:** `/login` now includes explicit **Sign in** and **Create account** tabs (email + password registration via Supabase Auth), optional OAuth providers, magic link, and password reset. Users who are already signed in are redirected to `/dashboard`. A **Sign out** control is shown in the dashboard.
- **Email links / cross-device magic links:** `/auth/callback` supports both PKCE `code` exchange and Supabase `token_hash` verification. To make magic links work when opened on a different browser/device, update the Supabase Auth email templates to link to:
  `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/dashboard`
  (and for recovery: `type=recovery&next=/auth/reset-password`). Make sure the production domain is listed in Supabase Authentication → URL Configuration (Site URL and Redirect URLs, including `/auth/callback`). Without the template change, default PKCE links require the same browser that requested the link.
- **Free quota guidance:** the dashboard shows today's remaining free AI pages and hides credit/debt balances during the free beta. Uploading validates the selected PDFs' total page count before creating a batch and blocks selections that exceed the remaining daily free allowance, so users are guided to split batches instead of waiting for failed processing.
- **Partial failures:** batches with some failed pages show a **Results incomplete** banner in the review workspace with user-friendly reasons. Failed pages are not charged. Users can upload affected PDFs as a new smaller batch; single-batch retry remains available for fully failed batches.
- **User-facing errors:** technical provider/database/SQL details are hidden by default. Set `BATCHDOC_SHOW_DIAGNOSTICS=true` in Vercel only for temporary operator debugging; keep it unset/false for normal production. Raw details remain in server logs and database error codes.
- **Batch list:** the dashboard paginates batches (20 per page) with Newer/Older navigation instead of hiding batches after the most recent 25.

## 10. Deployment and acceptance checks

After setting the environment variables, redeploy the Vercel production environment and open:

https://YOUR_DOMAIN/api/health

The response includes:
- checks.supabaseEnvironment, checks.supabaseAdmin, checks.coreReady
- checks.extractionProviderCredentials, checks.extractionProviderEnabled, checks.aiExtractionReady
- checks.ocrCredentials, checks.ocrEnabled, checks.ocrReady
- checks.legalContactConfigured
- checks.freeAccessMode, checks.paymentsEnabled
- checks.processingReady, checks.launchReady
- checks.mode (`free-access` or `billing-enabled`)
- checks.freeAiPagesPerDay (10), checks.freeAiPagesReset (`daily-utc`)
- checks.documentRetentionDays (30), checks.cleanupCronConfigured

These flags confirm environment presence and enable flags only; they do not prove that live AI/OCR provider calls succeed.

Before serving customers, test:
1. A selectable-text invoice, a scanned invoice, a purchase order, and a contract.
2. A multi-file batch and a batch that needs more than one processing request.
3. Source-page evidence, manual corrections, CSV, XLSX, and JSON exports.
4. AI failure and retry exhaustion; verify only completed pages are charged and failed pages restore the free allowance.
5. Batch deletion; confirm PDFs and derived document data are removed.
6. Self-serve **Delete all documents** with a test account; confirm batches and bucket objects under the user's prefix and `ocr-tmp/` prefix are removed while the account can still sign in.
7. Self-serve **Delete account and all data** with a disposable test account; confirm the Auth user, batches, and storage objects are removed and the login no longer works.
8. Public discovery and trust pages: `/security`, `/dpa`, `/privacy`, `/terms`, `/refunds`, `/contact`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/og-image.png`, and `/api/health` return expected content/status; confirm `canonical` and Open Graph URLs use your production domain.
9. Security headers are present (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, HSTS) and private pages are `noindex`.
10. When paid launch is enabled: successful Waffo checkout and duplicate webhook delivery; partial refund, full refund, spent-credit refund debt, and a subsequent purchase that repays debt.
11. Account UX: create an account with email/password, sign in, sign out, reset password, and test magic link in the same browser and on a different device; confirm `/login?error=auth_callback_failed` shows a friendly error.
12. Quota UX: select PDFs totaling more than the remaining free pages and confirm the upload is blocked before any batch is created; then upload a batch within the allowance.
13. Partial-failure UX: confirm a batch with at least one failed page shows the **Results incomplete** banner and does not expose provider/database internals.

## 11. Important operational limits

- 20 files per batch.
- 30 MB per PDF.
- 100 pages per PDF.
- 500 pages per batch.
- Up to 10 successfully AI-processed pages per account per UTC day are free; the daily allowance resets at 00:00 UTC and unused pages do not carry over. One paid credit covers one additional successfully completed page when paid launch is enabled; failed/unprocessed pages are restored during settlement.
- Uploaded documents and derived results are automatically removed after 30 days, or sooner when the batch is deleted.
- OCR and selectable-text extraction do not consume BatchDoc credits or the daily free AI allowance, but the third-party OCR provider may charge separately.
- AI and OCR calls have bounded serverless timeouts (45 s AI, 50 s OCR provider request, 60 s route `maxDuration`). The Vercel project plan must permit the configured function duration.
- Processing is request-driven and resumable, not a permanently running queue worker.

Do not expose any server-only key in client-side code or browser variables.
