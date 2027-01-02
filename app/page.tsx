import Link from "next/link";
import type { Metadata } from "next";
import JsonLd from "@/components/JsonLd";
import { createPageMetadata } from "@/lib/seo";
import { getSiteUrl, SITE_DESCRIPTION } from "@/lib/site";

export const metadata: Metadata = createPageMetadata({
  description: SITE_DESCRIPTION,
  path: "/",
});

const documents = [
  {
    title: "Commercial invoices",
    href: "/invoice-data-extraction",
    detail: "Extract invoice identifiers, dates, currency, subtotal, tax, totals, line items, and key commercial details for review.",
  },
  {
    title: "Business contracts",
    href: "/contract-data-extraction",
    detail: "Organize contract parties, effective dates, end dates, and payment terms with source-page evidence.",
  },
  {
    title: "Purchase orders",
    href: "/purchase-order-extraction",
    detail: "Capture PO identifiers, order and delivery dates, currency, subtotal, tax, and totals for verification.",
  },
];

const faqs = [
  {
    question: "What documents can BatchDoc AI extract?",
    answer: "BatchDoc AI processes PDF commercial invoices, purchase orders, and business contracts. Each batch can include up to 20 PDFs, with a 30 MB and 100-page limit per file and a 500-page batch limit.",
  },
  {
    question: "How much does BatchDoc AI cost?",
    answer: "BatchDoc AI is currently free to use. Each account includes up to 10 successfully AI-processed PDF pages per UTC day, resetting at 00:00 UTC. Failed or unprocessed pages are refunded, and no payment is required at this time.",
  },
  {
    question: "Does BatchDoc AI work with scanned PDFs?",
    answer: "Yes. Selectable PDF text is extracted directly, and image-only pages can be processed with OCR when the OCR provider is enabled. OCR output is still presented as suggestions for human review.",
  },
  {
    question: "Can I trust the extracted values without checking them?",
    answer: "No. AI and OCR results are suggestions that can be incomplete or wrong. Every value is paired with its source page and evidence excerpt so you can verify or correct it before exporting.",
  },
  {
    question: "What happens to my uploaded PDFs?",
    answer: "Uploaded PDFs are stored in a private storage bucket and are not made public or sold. PDFs, extracted text, AI suggestions, and review data are automatically deleted after 30 days; cleanup runs daily.",
  },
  {
    question: "Can I delete my documents or account?",
    answer: "Yes. You can delete any single batch, delete all documents and extracted data, or delete your account and all associated data from your dashboard. Active processing must finish before deletion completes.",
  },
  {
    question: "What export formats are available?",
    answer: "You can export Excel (XLSX), CSV, or JSON. The default Excel download aligns field labels with values, and invoice exports include a separate Line Items sheet; detailed and summary export views are also available.",
  },
  {
    question: "Does BatchDoc AI connect to accounting or ERP software?",
    answer: "Not currently. BatchDoc AI focuses on batch PDF extraction, human review, and clean XLSX, CSV, and JSON exports that you can import into your existing workflow.",
  },
];

export default function HomePage() {
  const siteUrl = getSiteUrl();
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "BatchDoc AI",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: siteUrl,
      description: SITE_DESCRIPTION,
      featureList: [
        "Batch PDF upload for invoices, purchase orders, and contracts",
        "Selectable text extraction and scanned-page OCR",
        "AI field extraction with source-page evidence",
        "Human review and correction workflow",
        "Invoice line items and arithmetic checks",
        "Duplicate file and duplicate invoice warnings",
        "Excel, CSV, and JSON export",
        "30-day automatic document deletion",
      ],
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
        description: "Up to 10 successfully AI-processed PDF pages free per account per UTC day",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map(item => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    },
  ];

  return (
    <main>
      <JsonLd data={structuredData} />
      <section className="hero">
        <div>
          <div className="eyebrow">Batch PDF data extraction · Free to use</div>
          <h1>Turn document piles into structured business data.</h1>
          <p>BatchDoc AI helps teams process commercial invoices, business contracts, and purchase orders in batches. Extract PDF text, recognize scanned pages with OCR, review AI field suggestions against source-page evidence, and export structured results.</p>
          <div className="actions">
            <a className="button" href="/login">Start for free</a>
            <a className="secondary" href="/pricing">Free usage details</a>
          </div>
          <div className="trust-points" aria-label="Service highlights">
            <span>✓ No credit card required</span>
            <span>✓ Private document storage</span>
            <span>✓ 30-day automatic deletion</span>
          </div>
          <p className="notice">You can currently use BatchDoc AI for free. Each account includes up to 10 successfully AI-processed PDF pages per day at no charge, resetting at 00:00 UTC. No payment is required at this time. We may introduce paid plans as the service grows and will communicate any pricing changes before charging users. AI and OCR availability depends on configured service providers. Verify every extracted field against the original document.</p>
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
          <div className="cards">{documents.map(item => <article className="info-card" key={item.title}><h3>{item.title}</h3><p>{item.detail}</p><Link className="text-link" href={item.href}>Explore {item.title.toLowerCase()} →</Link></article>)}</div>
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
          <p className="notice">OCR and AI processing send document contents to the configured third-party providers. Review the <Link className="text-link" href="/privacy">Privacy Policy</Link> and <Link className="text-link" href="/security">Security page</Link> before uploading confidential documents.</p>
        </div>
      </section>
      <section className="section" id="security">
        <div className="section-inner">
          <h2>Private by design, with deletion you control</h2>
          <p className="section-intro">Your documents are business records, not public content. BatchDoc AI limits access, deletes files automatically, and gives you self-serve deletion controls.</p>
          <div className="cards">
            <article className="info-card">
              <h3>Private storage and signed access</h3>
              <p>PDFs live in a private bucket protected by row-level security. Previews use signed links that expire, never permanent public URLs.</p>
            </article>
            <article className="info-card">
              <h3>30-day automatic retention</h3>
              <p>Uploaded PDFs and derived extraction data are automatically deleted after 30 days. A daily cleanup job purges expired batches.</p>
            </article>
            <article className="info-card">
              <h3>Delete documents or your account</h3>
              <p>Remove a single batch, delete all documents and extracted data, or close your account and all associated data from the dashboard.</p>
            </article>
          </div>
          <div className="actions">
            <Link className="secondary" href="/security">Security &amp; trust details</Link>
            <Link className="secondary" href="/dpa">Data Processing Agreement</Link>
          </div>
        </div>
      </section>
      <section className="section" id="faq" style={{background:"white"}}>
        <div className="section-inner">
          <h2>Frequently asked questions</h2>
          <p className="section-intro">Quick answers about supported documents, free usage, accuracy, retention, and exports.</p>
          <div className="faq-list">
            {faqs.map(item => <details className="faq-item" key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>)}
          </div>
          <div className="actions">
            <Link className="button" href="/login">Start a free batch</Link>
            <Link className="secondary" href="/contact">Ask a question</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
