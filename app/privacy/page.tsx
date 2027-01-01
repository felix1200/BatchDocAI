import Link from "next/link";
import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { getLegalInfo } from "@/lib/site";

export const metadata: Metadata = createPageMetadata({
  title: "Privacy Policy",
  description: "How BatchDoc AI protects uploaded PDF documents, account information, and extracted business data, including 30-day retention and self-serve deletion.",
  path: "/privacy",
});

export default function PrivacyPage() {
  const { legalName, email, address } = getLegalInfo();
  return <main className="dashboard">
    <div className="eyebrow">Legal</div>
    <h1>Privacy Policy</h1>
    <p className="muted">Effective date: January 1, 2027</p>
    <section className="panel">
      <h2>1. Who operates the service</h2>
      <p>{legalName} operates BatchDoc AI. Business address: {address}. Questions and privacy requests can be sent to {email}.</p>
      <h2>2. Information we process</h2>
      <p>We process account identifiers, email addresses, and basic profile information returned by your sign-in provider, as well as uploaded PDF files, extracted page text, AI-generated field suggestions, corrections you submit, line items, review status, and service usage and security records.</p>
      <h2>3. How we protect your documents</h2>
      <p>We take privacy seriously. Uploaded PDFs are stored in a private storage bucket with authenticated, server-side access controls and row-level security. We use document contents only to provide document text extraction, OCR when enabled, field extraction, review, export, troubleshooting, and security. We do not sell your documents, make them public, or use them for advertising. See our <Link className="text-link" href="/security">Security and Trust page</Link> for current safeguards.</p>
      <h2>4. Service providers</h2>
      <p>We rely on trusted infrastructure and service providers for authentication, database, private file storage, application hosting, email delivery, and, when enabled, automated OCR and AI extraction. These providers process data only as needed to deliver the service. Our <Link className="text-link" href="/dpa">Data Processing Agreement</Link> describes subprocessor categories and available contractual terms.</p>
      <h2>5. Retention and deletion</h2>
      <p>Uploaded PDFs, extracted text, AI suggestions, line items, and review results are automatically deleted after 30 days; cleanup runs daily. You can delete any batch that is not actively processing from its detail page, delete all documents and extracted data from your dashboard, or delete your account and all associated data from your dashboard. Account deletion removes your login, profile, documents, credit records, and related service data. Limited billing, security, or fraud-prevention records may be retained where required for legal compliance.</p>
      <h2>6. Security</h2>
      <p>We use authenticated access, private file storage, server-side authorization, row-level security, short-lived signed links, and restricted service credentials. No internet service can guarantee absolute security. Never upload passwords, payment-card details, medical records, government identifiers, or documents you are not authorized to process.</p>
      <h2>7. Your choices</h2>
      <p>You can delete each batch, delete all documents and extracted data, or delete your account and all associated data directly in your BatchDoc AI workspace. You may also contact support to request access, correction, export, or deletion of personal data, subject to records we are legally required to retain.</p>
      <h2>8. Children and sensitive data</h2>
      <p>BatchDoc AI is a business productivity service and is not designed for children or for processing medical records, government identifiers, payment-card data, or other highly sensitive regulated information.</p>
      <h2>9. Changes</h2>
      <p>We may update this policy as the service evolves. The effective date above will be revised when material changes are made.</p>
    </section>
  </main>;
}
