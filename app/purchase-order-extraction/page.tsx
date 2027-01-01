import Link from "next/link";
import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Purchase Order Data Extraction",
  description: "Batch extract purchase order numbers, order and delivery dates, currency, subtotal, tax, and totals from PDF purchase orders with source-page evidence and human review.",
  path: "/purchase-order-extraction",
});

export default function Page() {
  return <main className="dashboard">
    <div className="eyebrow">Batch PDF extraction</div>
    <h1>Purchase Order Data Extraction</h1>
    <p className="section-intro">Organize purchase order numbers, order dates, delivery dates, currency, subtotal, tax, and total from batches of PDF purchase orders. Review every suggested value against source-page evidence before exporting.</p>
    <section className="panel">
      <h2>Keep source evidence visible</h2>
      <p className="muted">The workflow is designed to leave missing information blank, flag uncertain or conflicting values, and preserve manually corrected fields. This makes it easier to check PO headers before transferring data into procurement or ERP systems.</p>
      <div className="actions"><Link className="button" href="/login">Start a purchase order batch</Link><Link className="secondary" href="/pricing">See free usage</Link></div>
    </section>
    <section className="panel">
      <h2>Purchase order processing steps</h2>
      <ol><li>Upload multiple purchase order PDFs.</li><li>Extract native text or recognize scanned pages with OCR.</li><li>Suggest PO identifiers, dates, currency, subtotal, tax, and totals.</li><li>Verify each field against the original document.</li><li>Export label/value Excel, CSV, or JSON results.</li></ol>
      <p className="notice">AI and OCR providers must be configured by the service operator. Extracted data is not automatically synchronized to an ERP or accounting system.</p>
    </section>
    <section className="panel">
      <h2>Related pages</h2>
      <p className="muted"><Link className="text-link" href="/invoice-data-extraction">Invoice extraction</Link> · <Link className="text-link" href="/contract-data-extraction">Contract extraction</Link> · <Link className="text-link" href="/security">Security and data retention</Link></p>
    </section>
  </main>;
}
