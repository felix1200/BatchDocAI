# BatchDoc AI

Batch Contract & Invoice Extractor — a standalone Next.js application for batch PDF intake and structured document data extraction.

## Current implementation

- Next.js App Router + TypeScript.
- Supabase Auth using cookie-based SSR sessions and email magic links.
- Independent Supabase project: `pygtnjgatzowvcbziihz` (US West).
- Private PDF storage bucket: `private-documents`.
- Authenticated batch upload flow using signed direct-to-Supabase Storage uploads (large files bypass the Vercel function body limit), with client-side PDF checks and limits: 20 files, 30 MB/file, 100 estimated pages/file, 500 estimated pages/batch.
- User-owned job/file/page records protected by Supabase RLS.
- SEO landing pages for commercial invoice, business contract, and purchase order extraction.
- Dashboard displays credit balance and uploaded batch history.
- CI workflow runs TypeScript checks and Next.js production build.

## Not yet enabled

- AI/OCR extraction provider and asynchronous worker.
- No extraction results are produced until an AI/OCR provider and worker are connected. The review/edit UI and CSV/JSON export routes are in place for future extraction results.
- XLSX export.
- Waffo checkout, webhook verification, and credit top-ups.
- Production deployment and domain.

Client-reported page counts are estimates and must be independently verified by the future server-side worker before any credit reservation. Uploads are stored privately but are **not processed**. No credits are deducted during upload. New accounts start at zero credits. Do not upload confidential or regulated documents until the production privacy and data-processing terms are published.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Install dependencies with `npm install`.
3. Run `npm run dev`.

## Environment

Browser-safe variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_APP_URL`

Server-only secrets will be added only when the corresponding integration is implemented. Never expose Supabase secret/service-role keys in `NEXT_PUBLIC_*` variables.

## Independent infrastructure

This repository is paired with its own Supabase project. It must not reuse Rainbow Breath / OurStory AI database tables, storage, payment products, credit balances, or secrets.
