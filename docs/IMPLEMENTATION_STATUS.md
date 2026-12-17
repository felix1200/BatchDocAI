# Implementation status

Last updated: 2026-12-16

## Implemented in main

- Next.js 15 App Router, TypeScript, pinned direct dependency versions.
- Supabase SSR auth with email magic-link sign-in and callback.
- User dashboard, credit balance display, batch list, and batch detail page.
- PDF client-side preflight and page-count estimate using pdf-lib.
- Per-file document type selection during upload (Invoice, Contract, Purchase Order, or Unknown); filename-based detection is only the default and can be overridden.
- Per-file document type correction on the batch details page; owners can change the type while the file is still uploaded and before rule suggestions exist. The API, column-level grant, and RLS policy restrict changes to the owner's `document_type` column.
- Built-in Node unit tests cover invoice, purchase-order, and contract field rules, ambiguous totals, page evidence, unknown document types, batch rule-readiness checks (including blank/scanned pages), and XLSX ZIP/worksheet structure. CI runs these tests before type checking and building.
- Purchase orders use separate `purchase_order_number`, `order_date`, and `delivery_date` fields, plus labeled subtotal, tax, total, and currency values.
- Signed direct-to-Supabase Storage upload flow:
  1. Authenticated init endpoint creates a batch and signed upload URLs.
  2. Browser uploads files directly to the private bucket (large PDFs do not pass through a Vercel Function).
  3. Authenticated finalize endpoint verifies uploaded objects and creates file/page records.
  4. Cancel endpoint cleans up incomplete batches.
- File limits: 20 per batch, 30 MB per file, 100 estimated pages per file, 500 estimated pages per batch.
- SEO pages for commercial invoices, business contracts, and purchase orders.
- Sitemap, robots, metadata, and GitHub Actions typecheck/build workflow.
- Extraction provider interface, strict Zod output schema, and anti-hallucination extraction instructions. Provider remains disabled; no external AI API is called.

## Live Supabase project

- Project ref: `pygtnjgatzowvcbziihz`
- URL: `https://pygtnjgatzowvcbziihz.supabase.co`
- Region: `us-west-1`
- Private bucket: `private-documents`
- RLS enabled on application tables; storage policies scope file paths to the authenticated user's UUID.
- New account credit balance: 0.
- Reservation and settlement RPCs are restricted to the server role.
- A consolidated bootstrap snapshot exists at `supabase/schema.sql`; it is reconstructed from the live catalog and has not yet been validated on a disposable fresh project.

## Explicitly not enabled

- No AI/OCR provider has been configured or called.
- A user-triggered, batch PDF text extraction route processes up to 10 selected pages per request. The batch UI skips already completed pages, shows completed/pending/failed counts, continues after failed page groups, and offers a failed-page retry action. The API records failed page status where possible and clears the failure when a retry succeeds. It extracts embedded text only; scanned-image OCR and AI field extraction remain disabled.
- A free, deterministic rule-based field suggestion route is implemented for clearly labeled invoice, purchase-order, and contract fields. The batch UI offers one-click sequential suggestions for files whose selectable text is complete, skips unknown document types and files with missing, incomplete, or blank-text pages, reports per-file failures, and preserves user-corrected fields. It stores page/evidence snippets, marks all suggestions for manual review, and leaves missing or conflicting values blank. PDF text reconstruction preserves line boundaries using PDF.js text baselines; contract party extraction supports a basic `between A and B` form. This is not AI extraction and does not charge credits.
- Server-side upload finalization downloads and validates each private PDF, verifies its byte size and actual page count, and rejects damaged/encrypted files before saving page records.
- Review/edit UI includes client-side filters by document type and review status (needs review, corrected, or no review flag); filtering does not change the full-batch export or save scope. Batch file list includes type and text-extraction filters plus extracted/failed/pending page totals and per-file field-suggestion counts. CSV/JSON/XLSX export routes are implemented. Detailed export preserves one row per field; an additional summary view exports one row per document with invoice, purchase-order, and contract columns plus review counts. CSV export neutralizes spreadsheet formula prefixes in untrusted values; XLSX is generated locally as an OpenXML workbook without a paid service. Workbook compatibility still needs a real Excel/LibreOffice file-open test.
- No Waffo product, webhook, or credit purchase is connected.
- No production Vercel project or custom domain has been created.

## Safety and correctness notes

- Browser-reported PDF page counts are estimates; server finalization independently verifies actual page counts before recording files. Text extraction does not reserve or charge credits.
- Uploading files does not reserve or deduct credits.
- Provider calls must not be enabled by merely adding an API key. Pricing, data-processing terms, customer disclosure, a verified worker, and operational tests must be completed first.
- Do not expose Supabase secret/service-role keys in browser code or `NEXT_PUBLIC_*` variables.
- Keep BatchDoc AI infrastructure separate from Rainbow Breath / OurStory AI.
