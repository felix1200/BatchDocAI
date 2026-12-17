# Implementation status

Last updated: 2026-12-17

## Implemented in main

- Next.js 15 App Router, TypeScript, pinned direct dependency versions.
- Supabase SSR auth with email magic-link sign-in and callback.
- User dashboard, credit balance display, batch list, and batch detail page.
- PDF client-side preflight and page-count estimate using pdf-lib.
- Per-file document type selection during upload (Invoice, Contract, Purchase Order, or Unknown); filename-based detection is only the default and can be overridden.
- Per-file document type correction on the batch details page; owners can change the type while the file is still uploaded and before rule suggestions exist.
- Signed direct-to-Supabase Storage upload flow with server-side PDF validation.
- File limits: 20 per batch, 30 MB per file, 100 estimated pages per file, 500 estimated pages per batch.
- SEO pages for commercial invoices, business contracts, and purchase orders; sitemap, robots, metadata, and GitHub Actions typecheck/build workflow.
- Built-in Node unit tests cover invoice, purchase-order, and contract field rules, ambiguous totals, page evidence, unknown document types, batch rule-readiness checks, XLSX structure, CSV safety, and billing catalog configuration.
- Batch selectable-text extraction, rule-based field suggestions, evidence-backed review/edit, filters, and detailed/summary CSV, JSON, and XLSX exports.
- Separate AI page lifecycle columns (`ai_status`, attempts, error and timestamps) from free selectable-text extraction state. Credit reservation now requires all pages to have non-empty selectable text and queues only the AI lifecycle; settlement verifies that charged credits exactly match completed AI pages and refunds the remainder.
- Extraction provider interface plus a configurable OpenAI-compatible Chat Completions adapter. The adapter remains disabled by default, validates document type/field allowlists and source-page evidence, and forces human review. No live external AI API has been configured or called.
- Waffo Pancake authenticated checkout route using the official `@waffo/pancake-ts` SDK. Checkout creates a server-side local payment order and passes its UUID as `orderMerchantExternalId`.
- Waffo Pancake raw webhook endpoint verifies `x-waffo-signature` and accepts `order.completed` events only.
- Server-only Supabase admin client and atomic `fulfill_pancake_order` RPC. A verified payment notification records the event, adds credits, writes a ledger entry, and marks the order paid in one database transaction. Duplicate webhook deliveries are idempotent.
- Pricing page, credit purchase UI, payment-return explanation, payment history, and dashboard links to pricing and payment history.

## Live Supabase project

- Project ref: `pygtnjgatzowvcbziihz`
- URL: `https://pygtnjgatzowvcbziihz.supabase.co`
- Region: `us-west-1`
- Private bucket: `private-documents`
- RLS enabled on application tables; storage policies scope file paths to the authenticated user's UUID.
- New account credit balance: 0.
- Reservation, settlement, and Pancake credit-fulfillment RPCs are restricted to the server role.
- AI extraction state migration applied: `20261217080358_separate_ai_page_processing_state`.
- A consolidated bootstrap snapshot exists at `supabase/schema.sql`; it is reconstructed from the live catalog and has not yet been validated on a disposable fresh project.

## Explicitly not enabled / remaining setup

- No AI provider credentials have been configured or live model calls tested. A text-only OpenAI-compatible adapter is implemented but remains disabled by default and is not yet exposed as a paid customer workflow. Scanned-image OCR remains disabled.
- Paid AI reservation/settlement now uses independent `ai_status` fields and does not overwrite free PDF text extraction status. A durable worker/queue and customer-facing paid processing endpoint are still not implemented.
- The current free rule-based field suggestions require selectable PDF text and manual review. They are not AI extraction and do not charge credits.
- The Waffo Pancake integration code and database fulfillment function are in place, but merchant credentials, product IDs/prices, webhook registration, and sandbox payment tests still need configuration. No real payment has been processed by this application yet.
- No credit package is shown until its Waffo product ID, price in cents, and credit quantity are configured as server environment variables.
- No production Vercel environment variables or custom domain have been confirmed.
- XLSX still needs a real Excel/LibreOffice file-open test.

## Safety and correctness notes

- Browser-reported PDF page counts are estimates; server finalization independently verifies actual page counts before recording files.
- Uploading files and free text extraction do not reserve or deduct credits.
- Do not enable paid AI/OCR credits until a provider, pricing and per-page unit economics, data-processing disclosures, verified worker, and operational tests are complete.
- Keep all Waffo private keys and Supabase secret keys server-only. Never expose them in browser code or `NEXT_PUBLIC_*` variables.
- Keep BatchDoc AI infrastructure separate from Rainbow Breath / OurStory AI.


## AI page state migration

The live database migration `20261217080358_separate_ai_page_processing_state` was applied and verified. `document_pages.status` remains dedicated to selectable-text extraction. `document_pages.ai_status` tracks the separate AI lifecycle (`pending`, `queued`, `processing`, `completed`, `failed`) with attempt count, error code, and timestamps. Credit reservation requires every page to have non-empty selectable text; settlement enforces one credit per completed page and refunds all uncompleted reserved pages. This does not enable paid processing: the worker and customer-facing endpoint remain disabled.


## AI file processing workflow

- Added authenticated `POST /api/documents/ai-process` for server-only AI processing. It reserves credits through the atomic RPC only after all pages contain selectable text, then claims and processes one PDF file per request.
- Provider output is validated against the file's page text and document type before it is persisted. Existing user-corrected fields are preserved; all new AI suggestions remain review-required.
- Each file has up to three attempts. A stale processing lease older than ten minutes is recovered on the next invocation. Once all files are terminal, the job settles atomically: one credit per completed page and the remainder refunded.
- Added an AI processing panel that appears only when `DOCUMENT_AI_ENABLED=true` and provider credentials are configured. It processes sequential requests and can resume a partially processed batch.
- This is resumable request-driven processing, not an always-on background worker. Long batches may require the user to press Continue. Provider credentials, pricing, OCR, payment product configuration, and live end-to-end tests remain prerequisites before enabling production charging.

- Added a file-level AI processing lease timestamp to recover interrupted serverless invocations without using a nonexistent `updated_at` column. Expired leases are retried only while the attempt budget remains; exhausted files are marked failed.


## Waffo payment security closure

# Implementation status

Last updated: 2026-12-17

## Implemented in main

- Waffo Pancake webhook verifies the signed raw body and processes one-time order completion and successful refund events.
- Payment fulfillment checks the provider-reported charged amount and currency against the locally stored package amount before crediting.
- Refund handling is idempotent, supports cumulative partial refunds, reverses credits proportionally, and records a credit debt when refunded credits have already been spent. Future purchases repay debt before adding spendable balance.
- Payment orders retain the actual charged amount, cumulative refunded amount, and reversed-credit total.
- Webhook event payloads are reduced to an allowlisted audit shape; no raw buyer details are persisted.

## Live Supabase project

- Project ref: pygtnjgatzowvcbziihz
- RLS enabled on application tables; payment webhook events remain server-only.
- Payment fulfillment and refund RPCs are executable only by service_role.

## Remaining payment validation

- Waffo merchant credentials, product IDs/prices, webhook registration, and sandbox tests still need to be configured and verified.
- The current package checkout has no coupon support. Payment fulfillment intentionally rejects a charged amount that differs from the configured package price.
- A Waffo refund event must include the actual refunded amount, original charged amount, and USD currency. If the provider omits these fields, the webhook fails closed and requires manual reconciliation rather than guessing.
- No real payment has been processed by this application yet.


## Additional Waffo integrity checks

- Checkout stores the exact Waffo product ID in the local payment order and includes the product ID/code in merchant-controlled order metadata. The signed `order.completed` webhook must echo both values, and the database compares them to the pending order before granting credits.
- The legacy four-argument fulfillment RPC and the intermediate amount-only overload have been removed; only the current service-role-only RPC is executable.
- Webhook amount parsing accepts only exact USD display values with at most two decimal places. Missing provider-reported charged/refunded amounts fail closed.


## Scanned PDF OCR and production readiness

- Added Mistral OCR REST adapter and an authenticated endpoint that processes up to 10 missing pages per request.
- OCR splits source PDFs into temporary page subsets, preserves original page numbering, saves Markdown text to private Supabase rows, and tracks attempts/errors per page.
- Added a per-file OCR lease to prevent concurrent OCR calls and allow stale-lease recovery.
- Selectable-text extraction now preserves existing OCR text and uses a server-side admin client only after verifying the authenticated user owns the batch/file.
- AI extraction validates every file type before reserving credits, claims page state individually, does not retry known non-retryable state errors forever, fills missing allowed fields with null, and reports the actual reserved-credit refund amount after settlement.
- Added customer deletion of completed/failed/uploaded batches, including removal of private PDFs and cascading extracted text/review records.
- Added Privacy, Terms, Refund Policy, and Contact pages. Configure `LEGAL_ENTITY_NAME`, `BUSINESS_ADDRESS`, and `SUPPORT_EMAIL` before production.
- Health endpoint now reports a launch-readiness boolean based on Supabase, Waffo products, AI/OCR providers, and legal contact details.
- Waffo webhook deduplication now uses the provider-documented `eventType + eventId` key rather than hashing the raw body.

- Processing-failure credit refunds now pay down outstanding payment-refund debt before restoring spendable balance. Waffo refund notifications must match the original provider order ID as well as the actual charged amount/currency.

- Added covering indexes for document ownership, processing-event lookup, payment history, and reconciliation issue lookup.
