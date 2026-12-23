import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How BatchDoc AI handles uploaded PDF documents, account information, and extracted business data.",
};

export default function PrivacyPage() {
  const legalName = process.env.LEGAL_ENTITY_NAME || "YuMuFeng";
  const email = process.env.SUPPORT_EMAIL || "yumufeng1219@gmail.com";
  const address = process.env.BUSINESS_ADDRESS || "SANDUN HANGZHOU ZHEJIANG";
  return <main className="dashboard">
    <div className="eyebrow">Legal</div>
    <h1>Privacy Policy</h1>
    <p className="muted">Effective date: December 22, 2026</p>
    <section className="panel">
      <h2>1. Who operates the service</h2>
      <p>{legalName} operates BatchDoc AI. Business address: {address}. Questions and privacy requests can be sent to {email}.</p>
      <h2>2. Information we process</h2>
      <p>We process account identifiers, email addresses, and basic profile information returned by your sign-in provider, as well as uploaded PDF files, extracted page text, AI-generated field suggestions, corrections you submit, and service usage and security records.</p>
      <h2>3. How documents are used</h2>
      <p>Uploaded PDFs are stored in a private storage bucket. We use their contents to provide document text extraction, OCR when enabled, field extraction, review, export, troubleshooting, and security. We do not intentionally make uploaded documents public.</p>
      <h2>4. Service providers and AI processing</h2>
      <p>We use Supabase for authentication, database, and private file storage; Vercel for application hosting; social identity providers when you choose a social sign-in method; and configured AI/OCR providers to process document contents when those features are enabled. Social identity providers return authentication and basic profile claims to Supabase; BatchDoc AI does not receive your social account password. AI/OCR providers process document content under their own terms and privacy practices. Review their data retention, training, and regional processing terms before uploading confidential documents.</p>
      <h2>5. Retention and deletion</h2>
      <p>Uploaded files, extracted text, and review results are retained in your account until you delete the relevant batch or request deletion through support, subject to limited records retained for security, fraud prevention, and legal compliance. You can request account or personal-data deletion by contacting support.</p>
      <h2>6. Security</h2>
      <p>We use authenticated access, private file storage, server-side authorization, and restricted service credentials. No internet service can guarantee absolute security. Never upload passwords, payment-card details, or documents you are not authorized to process.</p>
      <h2>7. Your choices</h2>
      <p>You can delete any batch that is not actively processing from its detail page. You may contact support to request account or personal-data deletion, subject to records we are legally required to retain.</p>
      <h2>8. Children and sensitive data</h2>
      <p>BatchDoc AI is a business productivity service and is not designed for children or for processing medical records, government identifiers, payment-card data, or other highly sensitive regulated information.</p>
      <h2>9. Changes</h2>
      <p>We may update this policy as the service evolves. The effective date above will be revised when material changes are made.</p>
    </section>
  </main>;
}
