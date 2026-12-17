import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Business Contract Data Extraction",
  description: "Organize parties, effective dates, end dates, and payment terms from batches of business contract PDFs.",
};

export default function Page() {
  return <main className="dashboard">
    <div className="eyebrow">Batch PDF extraction</div>
    <h1>Business Contract Data Extraction</h1>
    <p className="section-intro">Review batches of business contract PDFs and organize contracting parties, effective dates, end dates, and payment terms. Extracted values include page-level evidence so a reviewer can verify the wording in the original contract.</p>
    <section className="panel">
      <h2>Designed for traceable review</h2>
      <p className="muted">Missing terms remain blank, conflicting candidates are flagged, and AI suggestions are always marked for human review. BatchDoc AI does not interpret legal enforceability or replace legal counsel.</p>
      <a className="button" href="/login">Start a contract batch</a>
    </section>
    <section className="panel">
      <h2>Contract processing steps</h2>
      <ol><li>Upload multiple business contract PDFs.</li><li>Extract native PDF text or run OCR on scanned pages.</li><li>Suggest parties, dates, and payment terms.</li><li>Review every field against its source page.</li><li>Export structured results for further review.</li></ol>
      <p className="notice">AI and OCR providers must be configured by the service operator. This tool is not legal advice and should not be used to make legal decisions without professional review.</p>
    </section>
  </main>;
}
