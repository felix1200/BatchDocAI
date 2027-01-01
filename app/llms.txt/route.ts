import { getLegalInfo, getSiteUrl } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  const base = getSiteUrl();
  const { email } = getLegalInfo();
  const content = `# BatchDoc AI

> BatchDoc AI is a web application that turns batches of PDF commercial invoices, purchase orders, and business contracts into structured, reviewable data. It extracts selectable text, runs OCR on scanned pages when enabled, suggests fields with source-page evidence, lets a human verify or correct every value, and exports Excel (XLSX), CSV, or JSON.

Canonical site: ${base}

## Core workflow

1. Upload up to 20 PDFs per batch. Limits: 30 MB and 100 pages per file; 500 pages per batch. Password-protected or damaged PDFs are rejected.
2. Automatic processing extracts native PDF text, runs OCR for image-only pages when configured, and generates AI field suggestions with source-page evidence.
3. Human review shows each field next to its PDF page and evidence snippet. Users can correct values, edit invoice line items, confirm fields, and resolve duplicate warnings.
4. Export structured data as Excel, CSV, or JSON. Default Excel export is a label/value layout per document; invoice exports include a separate Line Items worksheet. Detailed and summary views are also available.

## Supported document types

- Commercial invoices: invoice number, vendor, invoice date, due date, currency, subtotal, tax, total, line items, and related fields.
- Purchase orders: PO number, order date, delivery date, currency, subtotal, tax, total, and related fields.
- Business contracts: parties, effective date, end date, payment terms, and related fields.

## Free usage

- Every account currently receives up to 10 successfully AI-processed PDF pages free per UTC day. The allowance resets at 00:00 UTC and unused pages do not roll over.
- Failed or unprocessed pages are refunded and do not consume the daily allowance.
- Upload, selectable-text extraction, OCR preparation, manual review, and exports do not consume the AI page allowance.
- No payment is required at this time; paid plans may be introduced later with clear notice before any charge.

## Privacy, security, and retention

- Uploaded PDFs are stored in a private bucket with row-level security and short-lived signed access links.
- Uploaded PDFs and derived document data are automatically deleted after 30 days; cleanup runs daily.
- Users can delete a single batch, delete all documents and extracted data, or delete their account and all data from the dashboard.
- BatchDoc AI does not sell documents, make them public, or use them for advertising.
- OCR and AI extraction send document contents to the configured infrastructure providers only as needed to deliver the service.
- Security details: ${base}/security
- Data Processing Agreement: ${base}/dpa

## Key pages

- Home: ${base}/
- Invoice data extraction: ${base}/invoice-data-extraction
- Purchase order extraction: ${base}/purchase-order-extraction
- Contract data extraction: ${base}/contract-data-extraction
- Pricing and free usage: ${base}/pricing
- Security and trust: ${base}/security
- Data Processing Agreement: ${base}/dpa
- Privacy Policy: ${base}/privacy
- Terms of Service: ${base}/terms
- Refund information: ${base}/refunds
- Contact and support: ${base}/contact

## Important limits

Extracted values are AI-generated suggestions, not verified accounting or legal records. Every field must be reviewed against the original document. BatchDoc AI is not an accounting system, ERP connector, legal advice service, or document-management platform. Do not upload passwords, payment-card data, medical records, government identifiers, or documents you are not authorized to process.

## Contact

Email: ${email}
`;
  return new Response(content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
