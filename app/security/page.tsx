import Link from "next/link";
import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { getLegalInfo } from "@/lib/site";

export const metadata: Metadata = createPageMetadata({
  title: "Security and Trust",
  description: "How BatchDoc AI protects uploaded PDFs and extracted data: private storage, row-level security, signed links, deletion controls, and 30-day automatic retention.",
  path: "/security",
});

export default function SecurityPage() {
  const { email } = getLegalInfo();
  return <main className="dashboard">
    <div className="eyebrow">Trust center</div>
    <h1>Security and trust at BatchDoc AI</h1>
    <p className="section-intro">BatchDoc AI is built for business documents that contain invoices, pricing, and contract terms. This page describes the controls actually in place today, what happens to your files, and how to exercise your privacy rights.</p>
    <p className="muted">Effective date: January 1, 2027</p>

    <section className="panel">
      <h2>Security at a glance</h2>
      <div className="cards trust-grid">
        <article className="info-card">
          <h3>Private document storage</h3>
          <p>Uploaded PDFs live in a private Supabase Storage bucket. Files are never publicly listed or served through permanent public links.</p>
        </article>
        <article className="info-card">
          <h3>Server-side authorization</h3>
          <p>Every document route checks your signed-in session. PostgreSQL row-level security restricts rows to their owner, and the service key stays server-only.</p>
        </article>
        <article className="info-card">
          <h3>Short-lived signed access</h3>
          <p>PDF previews use signed URLs that expire after one hour. Temporary OCR page images use signed URLs that expire after five minutes.</p>
        </article>
        <article className="info-card">
          <h3>30-day automatic deletion</h3>
          <p>Uploaded PDFs, extracted text, AI suggestions, and review results are automatically deleted after 30 days by a daily cleanup job.</p>
        </article>
        <article className="info-card">
          <h3>Self-serve deletion</h3>
          <p>You can delete a single batch, delete all documents and extracted data, or delete your account and all associated data from your workspace.</p>
        </article>
        <article className="info-card">
          <h3>No sale or advertising use</h3>
          <p>We do not sell your documents, make them public, or use them for advertising. Document contents are used only to provide the service and protect it.</p>
        </article>
      </div>
    </section>

    <section className="panel">
      <h2>How document processing works</h2>
      <p>When you upload a PDF batch, the service runs only the steps needed to produce reviewable results:</p>
      <ul>
        <li><strong>Upload and validation:</strong> PDFs are uploaded to private storage and verified on the server for file type, size, page count, and readability. Password-protected or damaged PDFs are rejected.</li>
        <li><strong>Text extraction:</strong> Selectable text is extracted on the server for review and evidence matching.</li>
        <li><strong>OCR when enabled:</strong> Image-only pages can be rendered to temporary PNG images in private storage and sent to the configured OCR provider using a short-lived signed image URL. Temporary images are removed after the request.</li>
        <li><strong>AI field extraction when enabled:</strong> Page text is sent over HTTPS to the configured AI provider to suggest structured fields and evidence excerpts. Suggestions are never treated as verified facts.</li>
        <li><strong>Human review and export:</strong> You review values against the source page, save corrections, and export the result.</li>
      </ul>
      <p className="notice">Processing requires sending document contents to the configured OCR and AI infrastructure providers. Do not upload passwords, payment-card numbers, government identifiers, medical records, or documents you are not authorized to process.</p>
    </section>

    <section className="panel">
      <h2>Access control and data isolation</h2>
      <ul>
        <li>Batch, file, page, extraction, line-item, and event records are protected with row-level security and scoped to the signed-in user.</li>
        <li>The administrative storage credential is used only in server-side routes and is never exposed to the browser.</li>
        <li>Batch processing, finalization, upload cancellation, and deletion use database locks so a batch cannot be modified or partially deleted while an active operation is running.</li>
        <li>Duplicate uploads are fingerprinted with SHA-256 and flagged before a new batch is created; duplicate invoices are surfaced as warnings during review.</li>
      </ul>
    </section>

    <section className="panel">
      <h2>Retention and deletion</h2>
      <p>Uploaded files and derived document data are retained for 30 days, then removed by the daily cleanup job. You can remove data sooner at any time:</p>
      <ul>
        <li><strong>Single batch:</strong> open a batch and choose <em>Delete batch and files</em>.</li>
        <li><strong>All documents:</strong> use <em>Delete all documents</em> in your dashboard to remove every batch, PDF, OCR temporary file, extracted field, correction, and line item while keeping your account.</li>
        <li><strong>Account and all data:</strong> use <em>Delete account and all data</em> to remove your login and associated service data. Limited billing or security records may be retained where required by law.</li>
      </ul>
      <p>Deletion removes the private storage objects and database records. Batches that are actively processing or have OCR/finalization in progress must finish before deletion completes.</p>
      <div className="actions">
        <Link className="button" href="/dashboard#data-privacy">Manage or delete your data</Link>
        <Link className="secondary" href="/privacy">Read the Privacy Policy</Link>
      </div>
    </section>

    <section className="panel">
      <h2>Service providers and DPA</h2>
      <p>We use trusted infrastructure providers for authentication, database, private storage, application hosting, email delivery, and, when enabled, OCR and AI extraction. These providers process data only as needed to deliver the service.</p>
      <p>Business customers can review our <Link className="text-link" href="/dpa">Data Processing Agreement</Link>. It describes processing purposes, data categories, subprocessor categories, breach notification, and deletion terms. A current subprocessor list and a countersigned DPA are available by emailing <a href={`mailto:${email}`}>{email}</a>.</p>
    </section>

    <section className="panel">
      <h2>Security limitations and certifications</h2>
      <p>No internet service can guarantee absolute security. We do not currently hold SOC 2 or ISO 27001 certifications and do not claim them. We rely on HTTPS/TLS in transit, encryption at rest provided by our managed infrastructure, least-privilege access, and prompt dependency and configuration review.</p>
      <p>Use a strong, unique password for your sign-in email and keep your email account protected. Sign out of shared devices when you finish working.</p>
    </section>

    <section className="panel">
      <h2>Report a security issue</h2>
      <p>If you believe you found a vulnerability, email <a href={`mailto:${email}`}>{email}</a> with a short description and reproduction steps. Please do not access or download other users&apos; data, disrupt the service, or include confidential documents in your report. We will review good-faith reports and respond as quickly as we can.</p>
    </section>
  </main>;
}
