import Link from "next/link";
import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Commercial Invoice Data Extraction",
  description: "Batch extract invoice numbers, vendors, dates, currencies, subtotal, tax, totals, and line items from commercial invoice PDFs with source-page evidence and human review.",
  path: "/invoice-data-extraction",
});

export default function Page() {
  return <main className="dashboard">
    <div className="eyebrow">Batch PDF extraction</div>
    <h1>Commercial Invoice Data Extraction</h1>
    <p className="section-intro">Process batches of commercial invoice PDFs and organize invoice number, vendor, invoice date, due date, currency, subtotal, tax, total, and line items into structured fields. Native PDF text and scanned pages can be prepared for extraction, then every AI suggestion is reviewed against its source-page evidence.</p>
    <section className="panel">
      <h2>Evidence-first invoice review</h2>
      <p className="muted">Each suggested value is paired with a source page and a verbatim evidence snippet where available. Missing or ambiguous values remain blank rather than being guessed. Invoice line items can be edited during review, and advisory arithmetic checks compare line totals, subtotal, tax, and total. Review the original invoice before exporting or importing data into accounting systems.</p>
      <div className="actions"><Link className="button" href="/login">Start an invoice batch</Link><Link className="secondary" href="/pricing">See free usage</Link></div>
    </section>
    <section className="panel">
      <h2>Invoice processing steps</h2>
      <ol><li>Upload multiple commercial invoice PDFs.</li><li>Extract selectable text or recognize scanned pages with OCR.</li><li>Generate field suggestions for invoice identifiers, vendor, dates, currency, totals, and line items.</li><li>Review and correct each value against the source document; duplicate invoice warnings flag repeated invoice numbers and totals.</li><li>Export Excel with a Line Items sheet, CSV, or JSON.</li></ol>
      <p className="notice">AI and OCR providers must be configured by the service operator. Extracted values are suggestions, not verified accounting records.</p>
    </section>
    <section className="panel">
      <h2>Related pages</h2>
      <p className="muted"><Link className="text-link" href="/purchase-order-extraction">Purchase order extraction</Link> · <Link className="text-link" href="/contract-data-extraction">Contract extraction</Link> · <Link className="text-link" href="/security">Security and data retention</Link></p>
    </section>
  </main>;
}
