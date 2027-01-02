# BatchDoc AI implementation and acceptance status

Last updated: 2027-01-01

## Current application

BatchDoc AI is a Next.js 15 / TypeScript application using Supabase Auth, Postgres, and private Supabase Storage.

Implemented application workflows:

- Email magic-link authentication, optional social OAuth sign-in (only providers enabled in Supabase Auth are displayed), username/password sign-in with password reset, user dashboard, batch list, and batch detail pages.
- Batch upload of up to 20 PDF files; 30 MB per file, 100 pages per file, and 500 pages per batch.
- Direct signed uploads to the private `private-documents` bucket.
- Server-side finalization verifies the uploaded object, actual byte size, PDF readability, encryption state, and actual page count before creating file/page records.
- Per-file document-type selection and correction for commercial invoices, business contracts, purchase orders, or unknown documents.
- Selectable-text extraction in bounded requests, with OCR text preserved when already present.
- Rule-based field suggestions with source page/evidence, manual review, correction, and filters.
- Detailed and summary CSV, JSON, and XLSX exports.
- Batch deletion for the owner, including private storage cleanup and cascading database records.
- Upload cancellation with private PDF and temporary OCR object cleanup; cancellation is rejected while a recent OCR lease is active.
- Selectable-text extraction and OCR share a per-file pre-AI processing lease, serialized with batch deletion/cancellation and AI credit reservation by locking the parent job row in PostgreSQL. Deletion/cancellation obtains a job-level lock before storage cleanup; active extraction is rejected, and failed deletion attempts release the lock. Stale operation locks are recoverable after 10 minutes.
- Upload finalization now acquires a parent-job coordination lock. Cancellation/deletion refuses to proceed during active finalization; OCR and AI credit reservation also refuse to run while a deletion/finalization marker exists. All coordination RPCs are service-role-only. Stale finalization markers can be reclaimed by retrying finalization after 10 minutes.
- Optional OpenAI-compatible AI field extraction and optional Qwen3.5-OCR for image-only/scanned pages. Both require server-side configuration.
- AI processing is request-driven and resumable; it is not a continuously running background worker. AI suggestions are always marked for human review.

## Latest pre-launch verification (2026-12-21)

Latest application-code commit before this documentation refresh: `f88cdba3a728e59966d0de75c37d431df15ac7ec`.

- GitHub Actions for the latest main commit completed successfully: dependency install, lint, unit tests, TypeScript check, and production build.
- Vercel's GitHub deployment status for the latest main commit reported `success` (deployment completed). The Vercel management API was not available to the connected inspection session, and the production health endpoint could not be independently fetched from that session; do not treat deployment status as end-to-end runtime verification.
- Live Supabase project is `ACTIVE_HEALTHY`. The recent OCR/deletion, AI reservation/deletion, upload finalization/cancellation, finalization lease hardening, and AI reservation/text-processing migrations are applied.
- Confirmed every public application table has RLS enabled; `private-documents` is a private bucket with owner-scoped read/upload/delete policies. The privileged SECURITY DEFINER RPCs are server-role-only and their bodies use schema-qualified table references.
- Found that authenticated table-level UPDATE privileges are intentionally absent for `document_files` and `document_extractions`. Updated the document-type, manual-review, and repeat rule-extraction API routes to perform narrowly scoped server-side writes only after authenticating the caller and verifying batch/file/field ownership. Document-type update also includes an atomic `status='uploaded'` filter to prevent a race with processing.
- The three permission-related route fixes are committed directly to `main`; no branch or pull request was created.

This is still not a full customer acceptance sign-off. Real authenticated upload/finalization, OCR and AI provider calls, manual review/export, Waffo checkout/webhook/refund, and deletion cleanup have not been exercised end-to-end against production. Confirm live provider credentials, all three Waffo product mappings, and legal contact values before taking customer payments.

## Production smoke test

A non-destructive browser smoke test was run against `https://batchdoc-ai.vercel.app/` on 2026-12-17.

| Route | Result |
|---|---|
| `/` | HTTP 200; rendered |
| `/pricing` | HTTP 200; rendered |
| `/privacy` | HTTP 200; rendered |
| `/terms` | HTTP 200; rendered |
| `/refunds` | HTTP 200; rendered |
| `/contact` | HTTP 200; rendered |
| `/login` | HTTP 200; rendered |
| `/signup` | No longer a route; account creation happens from `/login` (magic link creates the account) |
| `GET /api/health` | HTTP 200 at test time; configuration checks showed core server secret, AI, OCR, and legal contact were not configured |
| `GET /api/documents/upload` | HTTP 405, expected because upload requires POST |

This smoke test did not authenticate, upload a file, create records, call AI/OCR providers, or change production data. Public-page rendering is verified; the authenticated document lifecycle still requires end-to-end acceptance with test PDFs.

### Health endpoint observation (2027-01-01)

`GET https://batchdoc-ai.vercel.app/api/health` returned HTTP 200 with `mode: "free-access"`, `checks.coreReady`, `checks.aiExtractionReady`, `checks.ocrReady`, `checks.legalContactConfigured`, `checks.processingReady`, and `checks.launchReady` all `true`. This confirms that the expected server environment variables are present and enabled in the deployed environment; it does not prove live AI/OCR provider calls succeed or that the latest database migration is applied.

The health endpoint distinguishes core processing readiness from full launch readiness:
- `coreReady`: public Supabase configuration and server-only `SUPABASE_SECRET_KEY` are present.
- `aiExtractionReady`: core readiness plus enabled AI provider credentials.
- `ocrReady`: core readiness plus enabled OCR provider credentials.
- `launchReady`: includes core readiness, billing package configuration, AI/OCR configuration, and legal contact information.

These flags check environment presence only. They do not prove that a live third-party API call succeeds.

## Required server configuration for document processing

Configure in the Vercel production environment; never commit secret values.

### Supabase server access

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` — server-only Supabase secret key. Required by text extraction, OCR, AI processing, and other privileged server operations.

The live Supabase project ref is `pygtnjgatzowvcbziihz` (region `us-west-1`). The `private-documents` bucket is private and its storage policies scope user operations to the authenticated user's UUID.

### Optional AI field extraction

- `DOCUMENT_AI_ENABLED=true`
- `DOCUMENT_AI_BASE_URL`
- `DOCUMENT_AI_MODEL`
- `DOCUMENT_AI_API_KEY`

The provider must support OpenAI-compatible Chat Completions JSON mode. Use an approved provider/model for confidential business documents. AI calls have not yet been live-tested with production credentials.

### Scanned PDF OCR (Qwen3.5-OCR)

- `DOCUMENT_OCR_ENABLED=true`
- `DOCUMENT_OCR_API_KEY`
- `DOCUMENT_OCR_BASE_URL=https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1`
- `DOCUMENT_OCR_MODEL=qwen3.5-ocr`

OCR uses the Qwen3.5-OCR OpenAI-compatible Chat Completions endpoint (`/chat/completions`, appended to `DOCUMENT_OCR_BASE_URL` when absent). Each OCR request renders the missing page to a temporary PNG, stores it in the private bucket under `ocr-tmp/`, and sends a short-lived signed image URL to the provider as an `image_url` content part. Results are mapped to the original page; temporary PNGs are deleted after processing. Each page has up to three provider attempts. OCR does not deduct BatchDoc credits or the free AI page allowance, but the provider may charge the operator. Environment readiness does not prove that a live provider request succeeds; live OCR still requires synthetic-PDF acceptance testing.

### Public legal/contact information

- `LEGAL_ENTITY_NAME`
- `BUSINESS_ADDRESS`
- `SUPPORT_EMAIL`

These values populate public legal/contact pages and should be real before accepting customer documents.

## Test coverage and known validation gaps

Automated tests cover document field rules, evidence checks, unknown document types, CSV safety, XLSX structure, free-page quota calculations, configuration helpers, PDF.js text extraction/rendering smoke tests, and the Qwen OCR Chat Completions request contract (endpoint normalization, image_url payload and model, HTTPS enforcement, response parsing including `ocr_result.processed_text`, and sanitized provider errors). CI also runs lint, TypeScript checking, and a production build.

Still requiring end-to-end validation:

1. Authenticated upload and server-side finalization with real PDFs.
2. Selectable-text extraction and rule suggestions on a text PDF.
3. OCR on an image-only PDF with a configured Qwen3.5-OCR key and Chat Completions endpoint (rendered PNG + signed URL).
4. AI extraction with a configured provider key, including evidence validation and preservation of user corrections.
5. Manual field edits followed by CSV, JSON, and XLSX export; open the XLSX in Excel or LibreOffice.
6. Batch deletion and confirmation that the private storage objects and database rows are removed.
7. Upload cancellation, including cleanup of unfinalized files and temporary OCR objects.
8. Retry and resume behavior after an interrupted processing request.
9. Username/password sign-in and the profile-creation trigger after confirming `supabase/migrations/20261222190000_add_username_password_auth.sql` has been applied to the live Supabase project.

Synthetic test PDFs should be used; do not upload real customer documents during QA.

## Database and security notes

- Application tables have RLS enabled.
- Private storage policies limit authenticated users to their own UUID-prefixed paths.
- Server-only privileged RPCs are not executable by anon/authenticated roles.
- The consolidated `supabase/schema.sql` is a bootstrap snapshot reconstructed from the live catalog on 2026-12-15. It is missing later changes from `supabase/migrations/` (for example the `profiles.username` column and trigger, and the free-page allowance columns/RPC). It has not been validated on a disposable fresh Supabase project; treat `supabase/migrations/` as the source of truth for changes after that snapshot.
- Never expose `SUPABASE_SECRET_KEY`, AI keys, OCR keys, or payment secrets through `NEXT_PUBLIC_*` variables.

## Scope note

Billing and Waffo Pancake are tracked separately from this document-processing acceptance checklist. A successful public-page smoke test is not evidence that document processing is ready for customers.


## Free beta launch configuration (2026-12-22)

- Beta is the default application mode. Paid checkout is enabled only when `BATCHDOC_PAID_LAUNCH_ENABLED=true` is explicitly set; legacy billing variables cannot turn payments on by themselves. Payment checkout API returns HTTP 410 while beta mode is active, even if legacy Waffo credentials exist.
- Home and pricing pages now advertise a free beta. Pricing and terms explain the free daily AI page allowance; payment and additional paid processing are unavailable during beta.
- The existing atomic database credit reservation and settlement RPCs remain in use. They enforce the daily free allowance and prevent concurrent requests from bypassing the account limit. Failed/unprocessed pages follow the existing settlement/refund behavior.
- Public legal/contact pages now fall back to the owner-confirmed details: YuMuFeng; SANDUN HANGZHOU ZHEJIANG; yumufeng1219@gmail.com. Matching Vercel environment variables should still be configured for explicit production settings.
- Health endpoint reports beta mode, the ten-page allowance, AI/OCR configuration, and processing readiness. Environment checks do not prove successful live provider calls.
- Payments, Waffo products, and checkout are deliberately out of scope until a separate paid-launch decision.
- Still required before inviting external beta users: verify the actual Vercel project/environment, confirm AI and OCR Production credentials, and complete synthetic-PDF end-to-end tests. Never use real customer documents for initial QA.


## Free beta allowance update (2026-12-22)

- The free AI page allowance is 10 successfully AI-processed PDF pages per account per UTC day and resets at 00:00 UTC (superseded the earlier one-time lifetime rule).
- Login page now advertises the same 10-page beta allowance.
- Email magic-link submission disables the button and shows a 10-second countdown to prevent accidental duplicate sends.
- OAuth buttons are rendered only for providers reported enabled by Supabase Auth settings; supported providers include Google, GitHub, Facebook, Apple, Microsoft, LinkedIn, Discord, and X. Provider buttons do not imply that provider credentials are configured.
- Updated the shared quota constant, pricing and terms copy, health metadata, and AI-limit messaging.
- Database migration `20270102000000_daily_free_ai_pages.sql` updates the atomic `reserve_document_job_credits` RPC to reserve up to 10 free pages per UTC day; the allowance resets at 00:00 UTC without rollover. Failed pages still restore their reserved free allowance through the existing settlement RPC.
- Privacy Policy, Terms, pricing page, login page, dashboard, and batch workspace explain the daily reset (00:00 UTC) and the 30-day automatic deletion policy. `app/api/cron/cleanup` plus `vercel.json` schedule a daily cleanup that deletes batches and private storage objects older than 30 days when `CRON_SECRET` is configured.
- Resend is documented as the Supabase Auth custom SMTP provider for magic-link and password-reset email delivery. AI/OCR providers remain unchanged for now; Waffo checkout remains integrated but disabled behind `BATCHDOC_PAID_LAUNCH_ENABLED`.
- Workspace UX upgraded: upload panel supports drag-and-drop, per-file type selection, removal, and a progress bar; the completed batch workspace is split into a source PDF preview/evidence pane and a filterable review pane; failed batches can be retried via `POST /api/documents/[jobId]/retry` (requires migration `20270103000000_retry_failed_jobs.sql`).
- Invoice line-item extraction (`lineItems`), `vendor_name`, advisory arithmetic checks (line sum vs subtotal, subtotal + tax vs total), editable line items, and a second XLSX sheet `Line Items` are implemented. Requires migration `20270104000000_line_items_review_and_duplicates.sql`.
- Human review now tracks `reviewed` separately from `corrected`, supports confirming single fields, confirming all high-confidence fields, keyboard shortcuts (↑/↓ or J/K, Enter confirm, Ctrl/⌘+Enter save), and shows duplicate-invoice warnings within a batch and across earlier batches.
- Upload files are SHA-256 fingerprinted in the browser, verified again on the server, and checked against the user's previous uploads; duplicates trigger an explicit warning with “Skip duplicates” or “Upload anyway”. Still not implemented: password-protected PDFs, multi-invoice PDF splitting, accounting integrations/API, and a public sample-demo experience.
- Owner confirmed the selected AI and OCR services. The production environment still needs to be inspected and live synthetic-PDF calls must pass; provider selection confirmation alone does not prove production credentials or successful API calls.


- Supabase production migration `20261223012351_increase_free_ai_pages_to_ten` (repository file `supabase/migrations/20261222010000_increase_free_ai_pages_to_ten.sql`) was successfully applied. The database RPC now reserves against the 10-page account lifetime allowance; existing usage is preserved.

## Trust pages, self-serve deletion, and launch SEO/GEO (2027-01-01)

- Added public `/security` (Security and Trust) and `/dpa` (Data Processing Agreement template) pages, linked from the header, footer, homepage, pricing, contact, and legal pages. They describe private storage, RLS, signed access, processing transparency, subprocessor categories, 30-day retention, and deletion controls without publishing individual AI/OCR subprocessor names.
- Added dashboard **Your data & account** controls with two self-serve actions: **Delete all documents** (`DELETE /api/account/documents`) and **Delete account and all data** (`DELETE /api/account`). Both require `{ "confirm": "DELETE" }`, use the existing per-batch deletion locks (HTTP 409 while a batch is processing, finalizing, or running OCR), and remove private storage objects under both the user prefix and `ocr-tmp/` prefix. Account deletion also deletes the Supabase Auth user (cascading profile, credit, payment order, and document records) and signs out the local session.
- Privacy Policy, Terms, Contact, Pricing, and Refunds pages updated for self-serve deletion, consistent January 1, 2027 effective dates, and security/DPA links. Homepage copy updated to the daily 10-page UTC allowance and includes visible FAQ content.
- Launch polish: security headers in `next.config.ts`; custom 404 and error pages; `/icon.svg`; generated `/og-image.png`; `noindex` on dashboard, batch workspace, billing, and login pages; robots disallow `/dashboard`, `/api`, `/auth`, `/billing`.
- SEO/GEO: canonical and Open Graph/Twitter metadata helper, Organization/WebSite JSON-LD in the root layout, SoftwareApplication and FAQPage JSON-LD on the homepage, expanded sitemap with security/DPA/solution pages, AI-crawler-friendly robots rules, and `/llms.txt` summary for generative engines.
- Self-serve deletion is implemented in application code and requires no new database migration; it relies on `SUPABASE_SECRET_KEY` being configured. Production acceptance should still run the deletion flow with a disposable account and confirm bucket objects are gone.

## Launch UX for Western users (2027-01-01)

- Login now has explicit **Sign in** / **Create account** tabs with email + password sign-up via Supabase Auth, plus existing magic link, username/password, OAuth providers, and password reset. Already signed-in users are redirected from `/login` to `/dashboard`; the dashboard includes a **Sign out** button backed by `POST /api/auth/signout`.
- `/auth/callback` now handles both PKCE `code` and `token_hash` OTP verification for cross-device magic links/recovery when Supabase email templates are switched to the token-hash format. Callback failures show a friendly message on `/login?error=auth_callback_failed` instead of a blank error state.
- Dashboard shows remaining free AI pages prominently (daily UTC reset) and hides credit/debt balances during the free beta. UploadPanel validates selected PDF page count against the remaining daily free allowance before creating a batch, disables upload with a clear warning when exceeded, and re-checks server quota before AI extraction.
- Review workspace shows a **Results incomplete — N pages failed** banner with friendly reasons when partial processing occurs, and an export warning when fields still need review. Batch pages show only user-friendly errors by default; provider/model/migration/raw error details are hidden unless `BATCHDOC_SHOW_DIAGNOSTICS=true` is set for operator debugging. `BatchAutoProcessor` sanitizes technical API errors before display and keeps raw details in browser/server logs.
- Dashboard batch list paginated at 20 per page with Newer/Older links instead of a hard 25-batch limit. Homepage hero adds no-credit-card/private-storage/30-day deletion trust points.
- No new database migration is required for these UX changes. Production acceptance should test sign-up, sign-out, magic link cross-device handling, quota blocking, partial-failure display, and diagnostics disabled by default.
