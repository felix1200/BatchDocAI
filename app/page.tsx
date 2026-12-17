const documents = [
  { title: "Commercial invoices", detail: "Prepare invoice number, seller, buyer, dates, currency, subtotal, tax, and total for structured review." },
  { title: "Business contracts", detail: "Organize parties, effective dates, renewal terms, contract value, and governing law." },
  { title: "Purchase orders", detail: "Prepare PO number, supplier, buyer, order date, delivery date, currency, and totals." },
];

export default function HomePage() {
  return <>
    <main>
      <section className="hero">
        <div>
          <div className="eyebrow">Batch PDF data extraction · Early access</div>
          <h1>Turn document piles into structured business data.</h1>
          <p>BatchDoc AI is built for teams that work with commercial invoices, business contracts, and purchase orders. Upload PDFs in batches, extract selectable text, review field suggestions against page evidence, and export structured results.</p>
          <div className="actions"><a className="button" href="/login">Open workspace</a><a className="secondary" href="/pricing">View pricing</a></div>
          <p className="notice">Early-stage product. Automated AI extraction and scanned-document OCR are not enabled yet. Current text extraction and rule-based suggestions are free; upload test or non-confidential PDFs only.</p>
        </div>
        <div className="preview">
          <div className="preview-top"><strong>EXAMPLE DATA FORMAT</strong><span>Illustrative only</span></div>
          <div className="sheet">
            <h3>Commercial invoice · Field preview</h3>
            <div className="sheet-row"><span>Invoice number</span><span>INV-2026-018</span></div>
            <div className="sheet-row"><span>Invoice date</span><span>2026-11-28</span></div>
            <div className="sheet-row"><span>Currency</span><span>USD</span></div>
            <div className="sheet-row"><span>Total amount</span><span>$12,480.00</span></div>
          </div>
          <div className="trust">Illustrative sample values — not generated from an uploaded document.</div>
        </div>
      </section>
      <section className="section" id="documents"><div className="section-inner">
        <h2>Start with the business documents that create repetitive work</h2>
        <p className="section-intro">The first release is focused on common document types and essential header fields, rather than complex line-item extraction.</p>
        <div className="cards">{documents.map(d=><article className="info-card" key={d.title}><h3>{d.title}</h3><p>{d.detail}</p></article>)}</div>
      </div></section>
      <section className="section" id="how-it-works" style={{background:"white"}}><div className="section-inner">
        <h2>A review-first workflow</h2><p className="section-intro">The product is designed to keep people in control of important business data.</p>
        <div className="steps"><div><div className="step-number">01 / UPLOAD</div><h3>Add PDF files in batches</h3><p className="muted">The workspace supports private PDF upload with per-file and batch limits.</p></div><div><div className="step-number">02 / VERIFY</div><h3>Check fields against evidence</h3><p className="muted">Suggestions include source pages, evidence text, and review flags.</p></div><div><div className="step-number">03 / EXPORT</div><h3>Use structured results</h3><p className="muted">Export detailed fields or one-row-per-document summaries to CSV, JSON, and Excel.</p></div></div>
        <p className="notice">Automated AI extraction, OCR for scanned pages, and paid processing are not yet available. Do not upload confidential, personal, financial, or regulated documents.</p>
      </div></section>
    </main>
  </>;
}
