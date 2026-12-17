import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Refund Policy",
  description: "How BatchDoc AI handles credit purchases, payment errors, and refunds.",
};

export default function RefundsPage() {
  const email = process.env.SUPPORT_EMAIL;
  return <main className="dashboard">
    <div className="eyebrow">Billing</div>
    <h1>Refund Policy</h1>
    <p className="muted">Effective date: December 17, 2026</p>
    <section className="panel">
      <h2>Payment problems</h2>
      <p>If you were charged more than once, the amount charged does not match the package shown at checkout, or credits were not added after a successful payment, contact support with your payment reference. We will investigate the provider notification and correct confirmed errors.</p>
      <h2>Refund requests</h2>
      <p>Refund requests are reviewed in accordance with applicable consumer-protection laws, the circumstances of the purchase, and the payment provider&apos;s rules. Where a refund is approved, the corresponding credits may be removed from your account. If those credits have already been used, the account may show a credit balance adjustment or debt until reconciled.</p>
      <h2>Processing failures</h2>
      <p>For paid AI extraction, credits are reserved before processing and final charges are based on successfully completed pages. Credits reserved for failed or unprocessed pages are returned automatically after settlement. OCR and free text extraction do not deduct credits.</p>
      <h2>How to request help</h2>
      {email
        ? <p>Email <a href={"mailto:" + email}>{email}</a> with your account email, order reference, and a short description. Do not send card numbers or security codes.</p>
        : <p className="notice">Support contact details are being configured. Please check back shortly.</p>}
    </section>
  </main>;
}
