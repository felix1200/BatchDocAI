import Link from "next/link";
import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { getLegalInfo } from "@/lib/site";

export const metadata: Metadata = createPageMetadata({
  title: "Terms of Service",
  description: "Terms governing use of BatchDoc AI, including acceptable use, human review requirements, free daily usage, and data deletion.",
  path: "/terms",
});

export default function TermsPage() {
  const { legalName, email } = getLegalInfo();
  return <main className="dashboard">
    <div className="eyebrow">Legal</div>
    <h1>Terms of Service</h1>
    <p className="muted">Effective date: January 1, 2027</p>
    <section className="panel">
      <h2>1. Agreement</h2>
      <p>These terms govern your use of BatchDoc AI, operated by {legalName}. By creating an account or using the service, you agree to these terms.</p>
      <h2>2. The service</h2>
      <p>BatchDoc AI provides batch PDF upload, text extraction, optional OCR, AI-assisted field suggestions, human review tools, duplicate warnings, line-item review, and structured exports. Features and limits may change as the service develops.</p>
      <h2>3. Your responsibilities</h2>
      <p>You must have the right to upload and process each document. You are responsible for the accuracy of source documents, reviewing extracted results, and deciding whether exported information is suitable for your business use. Do not upload unlawful content, malware, credentials, payment-card data, or information you are not authorized to disclose to configured service providers.</p>
      <h2>4. AI output and human review</h2>
      <p>AI and OCR outputs can be incomplete, inaccurate, or misleading. They are suggestions, not legal, tax, accounting, financial, or professional advice. You must verify every field against the original document before relying on it. Duplicate warnings and arithmetic checks are advisory and may miss issues.</p>
      <h2>5. Free access and future pricing</h2>
      <p>BatchDoc AI is currently available without payment. Each account may process up to 10 successfully AI-processed PDF pages free per UTC day. The daily allowance resets at 00:00 UTC; unused pages do not roll over. Failed or unprocessed pages do not count as successfully processed free pages. OCR and selectable-text preparation do not consume the daily AI allowance.</p>
      <p>We may introduce paid plans or usage-based charges as the service grows. No user will be charged unless and until paid access is made available, the applicable pricing is clearly displayed, and the user takes an action that expressly agrees to the charge. We will provide notice of pricing changes before charging for previously free access. Uploaded documents and derived review data are automatically deleted after 30 days as described in our <Link className="text-link" href="/privacy">Privacy Policy</Link>.</p>
      <h2>6. Availability and limits</h2>
      <p>We may apply file-size, page-count, batch-size, request, and fair-use limits to protect service reliability. We do not guarantee uninterrupted or error-free operation. Free features and limits may be changed with reasonable notice where practicable.</p>
      <h2>7. Suspension and termination</h2>
      <p>We may restrict access where necessary to protect the service, comply with law, investigate abuse, or respond to security risks. You may stop using the service at any time and delete batches, all documents, or your account from your dashboard.</p>
      <h2>8. Limitation</h2>
      <p>To the extent permitted by law, BatchDoc AI is provided on an as-available basis. We are not responsible for business decisions made solely from unverified extraction results. Nothing in these terms excludes rights or liabilities that cannot legally be excluded.</p>
      <h2>9. Contact</h2>
      <p>For questions, privacy requests, or support, contact {email}. Business customers can review our <Link className="text-link" href="/dpa">Data Processing Agreement</Link>.</p>
    </section>
  </main>;
}
