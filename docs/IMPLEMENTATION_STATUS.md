# Implementation status

Last updated: 2026-12-14

## Implemented in main

- Next.js 15 App Router, TypeScript, pinned direct dependency versions.
- Supabase SSR auth with email magic-link sign-in and callback.
- User dashboard, credit balance display, batch list, and batch detail page.
- PDF client-side preflight and page-count estimate using pdf-lib.
- Signed direct-to-Supabase Storage upload flow:
  1. Authenticated init endpoint creates a batch and signed upload URLs.
  2. Browser uploads files directly to the private bucket (no large PDF payload passes through a Vercel Function).
  3. Authenticated finalize endpoint verifies the objects exist and creates file/page records.
  4. Cancel endpoint cleans up incomplete batches.
- File limits: 20 per batch, 30 MB per file, 100 estimated pages per file, 500 estimated pages per batch.
- SEO pages for commercial invoices, business contracts, and purchase orders.
- Sitemap, robots, metadata, and GitHub Actions typecheck/build workflow.

## Live Supabase project

- Project ref: `pygtnjgatzowvcbziihz`
- URL: `https://pygtnjgatzowvcbziihz.supabase.co`
- Region: `us-west-1`
- Private bucket: `private-documents`
- RLS enabled on application tables; storage policies scope file paths to the authenticated user's UUID.
- New account credit balance: 0.
- Reservation and settlement RPCs are restricted to the server role.

## Explicitly not enabled

- No AI/OCR provider has been configured or called.
- No asynchronous extraction worker is deployed.
- Review/edit UI and CSV/JSON export routes are implemented, but remain empty until the extraction worker writes result rows. XLSX export is not implemented.
- No Waffo product, webhook, or credit purchase is connected.
- No production Vercel project or custom domain has been created.

## Safety and correctness notes

- Browser-reported PDF page counts are estimates. The future worker must independently inspect each stored PDF and verify actual page counts before reserving or charging credits.
- Uploading files does not reserve or deduct credits.
- Do not expose Supabase secret/service-role keys in browser code or `NEXT_PUBLIC_*` variables.
- Keep BatchDoc AI infrastructure separate from Rainbow Breath / OurStory AI.
