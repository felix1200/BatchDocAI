const documents = [
  { title: "Commercial invoices", detail: "Capture invoice number, seller, buyer, dates, currency, subtotal, tax, and total." },
  { title: "Business contracts", detail: "Identify parties, effective dates, renewal terms, contract value, and governing law." },
  { title: "Purchase orders", detail: "Extract PO number, supplier, buyer, order date, delivery date, currency, and totals." },
];

export default function HomePage() {
  return <>
    <main>
      <section className="hero">
        <div>
          <div className="eyebrow">Batch PDF data extraction</div>
          <h1>Turn document piles into structured business data.</h1>
          <p>Extract key fields from commercial invoices, business contracts, and purchase orders in batches. Review every value with page-level evidence, then export clean data to Excel, CSV, or JSON.</p>
          <div className="actions"><a className="button" href="/login">Get started</a><a className="secondary" href="#how-it-works">See how it works</a></div>
          <p className="notice">Built for operations, finance, procurement, and trade teams.</p>
        </div>
        <div className="preview">
          <div className="preview-top"><strong>EXTRACTION PREVIEW</strong><span>3 PDFs · Example layout</span></div>
          <div className="sheet">
            <h3>Commercial invoice · Extracted fields</h3>
            <div className="sheet-row"><span>Invoice number</span><span>INV-2026-018</span></div>
            <div className="sheet-row"><span>Invoice date</span><span>2026-11-28</span></div>
            <div className="sheet-row"><span>Currency</span><span>USD</span></div>
            <div className="sheet-row"><span>Total amount</span><span>$12,480.00</span></div>
          </div>
          <div className="trust">Illustrative interface preview — not a real extraction result.</div>
        </div>
      </section>
      <section className="section" id="documents"><div className="section-inner">
        <h2>Extract the fields your team actually needs</h2>
        <p className="section-intro">Start with common business documents. Missing or conflicting values should be flagged for review, never silently guessed.</p>
        <div className="cards">{documents.map(d=><article className="info-card" key={d.title}><h3>{d.title}</h3><p>{d.detail}</p></article>)}</div>
      </div></section>
      <section className="section" id="how-it-works" style={{background:"white"}}><div className="section-inner">
        <h2>From PDFs to review-ready data</h2><p className="section-intro">A simple batch workflow with visibility into what was found and where it came from.</p>
        <div className="steps"><div><div className="step-number">01 / UPLOAD</div><h3>Upload your PDFs</h3><p className="muted">Add multiple files in one batch and see the estimated page count before processing.</p></div><div><div className="step-number">02 / REVIEW</div><h3>Check extracted fields</h3><p className="muted">Review values alongside their source page and evidence text. Correct anything uncertain.</p></div><div><div className="step-number">03 / EXPORT</div><h3>Export your data</h3><p className="muted">Download structured results in spreadsheet-friendly CSV or machine-readable JSON.</p></div></div>
      </div></section>
    </main>
  </>;
}
