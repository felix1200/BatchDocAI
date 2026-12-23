import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Beta & Refund Information",
  description: "Payment and refund information for BatchDoc AI.",
};

export default function RefundsPage() {
  const email = process.env.SUPPORT_EMAIL || "yumufeng1219@gmail.com";
  return <main className="dashboard">
    <div className="eyebrow">Free beta</div>
    <h1>Beta &amp; Refund Information</h1>
    <p className="muted">Effective date: December 22, 2026</p>
    <section className="panel">
      <h2>No payments during the beta</h2>
      <p>BatchDoc AI is currently offered as a free beta. Checkout and credit purchases are disabled, and no payment is required to use the included beta allowance.</p>
      <h2>Payment or billing questions</h2>
      <p>If you believe you were charged in error in connection with BatchDoc AI, contact <a href={"mailto:" + email}>{email}</a> with the transaction reference. Do not send card numbers or security codes.</p>
      <h2>Future paid plans</h2>
      <p>If paid plans are introduced after the beta, applicable prices, billing terms, and refund rules will be published before checkout is enabled.</p>
    </section>
  </main>;
}
