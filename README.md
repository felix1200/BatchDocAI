# BatchDoc AI

BatchDoc AI is a Next.js application for batch PDF intake, scanned-document OCR, AI-assisted field extraction, human review, and structured exports.

## Product workflow

1. Create an account or sign in from `/login` with email + password, email magic link, username/password (existing accounts), or an enabled social provider. Signed-in users can sign out from the dashboard.
2. Upload up to 20 PDF files per batch (30 MB and 100 pages per file; 500 pages per batch). During the free beta the uploader checks the selected PDFs' total page count against the remaining daily free AI allowance before creating a batch.
3. Extract selectable PDF text for free.
4. Recognize scanned/image-only pages with the configured Qwen3.5-OCR provider through the OpenAI-compatible Chat Completions API (each page is rendered to a temporary PNG in private storage and sent to the provider as a short-lived signed image URL).
5. Run AI-assisted field extraction for commercial invoices, purchase orders, and business contracts.
6. Review source-page evidence, correct fields, and export detailed or per-document CSV/XLSX/JSON results.
7. Delete completed or failed batches, including private PDFs and derived page data.

AI fields are suggestions and always require human review. The current AI adapter supports OpenAI-compatible Chat Completions endpoints with JSON mode. OCR uses the Qwen3.5-OCR Chat Completions endpoint with image input. AI extraction and OCR are independently configured with server-side environment variables.

## Billing

BatchDoc AI currently runs as a free beta: every account receives up to 10 successfully AI-processed pages per UTC day, and the allowance resets at 00:00 UTC (unused pages do not roll over). Paid checkout is disabled unless `BATCHDOC_PAID_LAUNCH_ENABLED=true` is explicitly configured; when traffic grows, paid plans can be enabled through the existing Waffo integration.

Waffo Pancake authenticated checkout is integrated behind that opt-in flag. The server creates a local order tied to the exact configured Waffo product, and only a signature-verified order.completed webhook can grant credits. refund.succeeded notifications reverse credits proportionally. If refunded credits have already been spent, the account records debt and future purchases or processing refunds repay that debt first.

One page of daily free allowance or one paid credit is reserved per page before AI extraction and only successfully completed AI pages are charged. Unprocessed/failed page reservations are returned during settlement. Upload, selectable-text extraction, OCR preparation, manual review, and exports do not consume BatchDoc credits.

## Review, line items, and duplicate protection

Commercial invoices also extract editable line items (`description`, `quantity`, `unitPrice`, `taxRate`, `amount`) with page-level evidence. The default XLSX export includes a second `Line Items` sheet, and JSON exports include a `lineItems` array. The review workspace tracks `reviewed` separately from `corrected`, supports batch confirm for high-confidence fields, keyboard shortcuts, advisory invoice arithmetic checks (line totals vs subtotal, subtotal + tax vs total), and duplicate-invoice warnings across the current batch and earlier batches. Uploads are fingerprinted with SHA-256 so repeated PDFs prompt for confirmation before creating another batch.

## Privacy, security, and retention

Uploaded PDFs and derived page text, extraction results, and review data are stored privately and automatically deleted after 30 days (or sooner when you delete a batch). A daily Vercel Cron job calls `/api/cron/cleanup`, authenticated with `CRON_SECRET`, to purge expired batches and their storage objects. Sign-in emails can be delivered through Resend as the Supabase Auth custom SMTP provider (see `docs/PRODUCTION_SETUP.md`).

Public trust pages are available at `/security` and `/dpa` (Data Processing Agreement template and subprocessor categories). In the dashboard, users can self-serve **Delete all documents** or **Delete account and all data**; both routes require a signed-in session, confirmation, and server-only admin storage access. See `docs/PRODUCTION_SETUP.md` for operational notes.

## Launch UX

- The login page provides separate **Sign in** and **Create account** tabs, friendly auth callback errors, and cross-device email link support when the Supabase email template uses `token_hash`.
- The dashboard shows remaining daily free AI pages prominently and hides credit/debt balances during the free beta; batches are paginated (20 per page).
- Partial batch failures show a **Results incomplete** banner in review, listing affected pages and friendly reasons without charging failed pages.
- Technical provider/database messages are hidden from end users by default; set `BATCHDOC_SHOW_DIAGNOSTICS=true` only temporarily for operator debugging. Raw details remain in server logs and stored error codes.

## SEO and GEO

The app publishes canonical metadata, Open Graph/Twitter cards, a generated `/og-image.png`, JSON-LD structured data (Organization, WebSite, SoftwareApplication, FAQPage), `/robots.txt`, `/sitemap.xml`, and an LLM-readable `/llms.txt`. Public marketing, solution, trust, and legal pages are indexable; private dashboard, billing, auth, and API routes are excluded. Set `NEXT_PUBLIC_APP_URL` to the canonical production domain before launch.

## Infrastructure

- Next.js App Router, TypeScript, React.
- Supabase Auth, PostgreSQL, RLS, and private Storage bucket private-documents.
- Vercel deployment.
- Waffo Pancake payment checkout and webhook verification.
- OpenAI-compatible AI extraction provider (configurable).
- Qwen3.5-OCR provider via the OpenAI-compatible Chat Completions API with image input (configurable).
- Request-driven resumable processing; one AI file or one OCR page is processed per bounded request. No always-on worker is required.

## Local development

1. Copy .env.example to .env.local.
2. Install dependencies with npm install.
3. Run npm run dev.

## Production setup

Follow docs/PRODUCTION_SETUP.md and docs/IMPLEMENTATION_STATUS.md. The /api/health endpoint reports configuration checks and a launchReady boolean.

Never expose SUPABASE_SECRET_KEY, Waffo private keys, or AI/OCR API keys through NEXT_PUBLIC_* variables. Do not commit secrets.

## Independent infrastructure

This repository uses its own Supabase project (pygtnjgatzowvcbziihz). It must not reuse Rainbow Breath / OurStory AI database tables, storage, payment products, credit balances, or secrets.
