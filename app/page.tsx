const documents = [
  { title: "Commercial invoices", detail: "Extract invoice identifiers, dates, currency, totals, and key commercial details for review." },
  { title: "Business contracts", detail: "Organize contract parties, effective dates, end dates, and payment terms." },
  { title: "Purchase orders", detail: "Capture PO identifiers, order and delivery dates, currency, and totals." },
];

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <div>
          <div className="eyebrow">Batch PDF data extraction · Free to use</div>
          <h1>Turn document piles into structured business data.</h1>
          <p>BatchDoc AI helps teams process commercial invoices, business contracts, and purchase orders in batches. Extract PDF text, recognize scanned pages with OCR, review AI field suggestions against source-page evidence, and export structured results.</p>
          <div className="actions">
            <a className="button" href="/login">Start for free</a>
            <a className="secondary" href="/pricing">Free usage details</a>
          </div>
          <p className="notice">You can currently use BatchDoc AI for free. Each account includes 10 successfully AI-processed PDF pages at no charge. No payment is required at this time. We may introduce paid plans as the service grows and will communicate any pricing changes before charging users. AI and OCR availability depends on configured service providers. Verify every extracted field against the original document.</p>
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
      <section className="section" id="documents">
        <div className="section-inner">
          <h2>Built around common business PDFs</h2>
          <p className="section-intro">Start with document headers and key fields. Every extracted value includes source evidence for human verification.</p>
          <div className="cards">{documents.map(item => <article className="info-card" key={item.title}><h3>{item.title}</h3><p>{item.detail}</p></article>)}</div>
        </div>
      </section>
      <section className="section" id="how-it-works" style={{background:"white"}}>
        <div className="section-inner">
          <h2>A review-first workflow</h2>
          <p className="section-intro">Keep people in control of important business data.</p>
          <div className="steps">
            <div><div className="step-number">01 / UPLOAD</div><h3>Add PDFs in batches</h3><p className="muted">Upload private PDFs with per-file and batch limits.</p></div>
            <div><div className="step-number">02 / EXTRACT</div><h3>Read text and scanned pages</h3><p className="muted">Use native PDF text extraction or OCR for image-only pages.</p></div>
            <div><div className="step-number">03 / REVIEW</div><h3>Verify page evidence</h3><p className="muted">Check AI suggestions, correct values, and export structured data.</p></div>
          </div>
          <p className="notice">OCR and AI processing send document contents to the configured third-party providers. Review the Privacy Policy and provider terms before uploading confidential documents.</p>
        </div>
      </section>
    </main>
  );
}
