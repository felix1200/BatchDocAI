import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Commercial Invoice Data Extraction",
  description: "Batch extract invoice numbers, dates, currencies, subtotal, tax, and totals from commercial invoice PDFs with source evidence.",
};

export default function Page() {
  return <main className="dashboard">
    <div className="eyebrow">Batch PDF extraction</div>
    <h1>Commercial Invoice Data Extraction</h1>
    <p className="section-intro">Process batches of commercial invoice PDFs and organize invoice number, invoice date, due date, currency, subtotal, tax, and total into structured fields. Native PDF text and scanned pages can be prepared for extraction, then every AI suggestion is reviewed against its source-page evidence.</p>
    <section className="panel">
      <h2>Evidence-first invoice review</h2>
      <p className="muted">Each suggested value is paired with a source page and a verbatim evidence snippet where available. Missing or ambiguous values remain blank rather than being guessed. Review the original invoice before exporting or importing data into accounting systems.</p>
      <a className="button" href="/login">Start an invoice batch</a>
    </section>
    <section className="panel">
      <h2>Invoice processing steps</h2>
      <ol><li>Upload multiple commercial invoice PDFs.</li><li>Extract selectable text or recognize scanned pages with OCR.</li><li>Generate field suggestions for invoice identifiers, dates, currency, and totals.</li><li>Review and correct each value against the source document.</li><li>Export detailed records or one-row-per-document summaries.</li></ol>
      <p className="notice">AI and OCR providers must be configured by the service operator. Extracted values are suggestions, not verified accounting records.</p>
    </section>
  </main>;
}
