import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { getLegalInfo } from "@/lib/site";

export const metadata: Metadata = createPageMetadata({
  title: "Beta & Refund Information",
  description: "Payment and refund information for BatchDoc AI. The service is currently a free beta with no payments required.",
  path: "/refunds",
});

export default function RefundsPage() {
  const { email } = getLegalInfo();
  return <main className="dashboard">
    <div className="eyebrow">Free beta</div>
    <h1>Beta &amp; Refund Information</h1>
    <p className="muted">Effective date: January 1, 2027</p>
    <section className="panel">
      <h2>No payments during the beta</h2>
      <p>BatchDoc AI is currently offered as a free beta. Checkout and credit purchases are disabled, and no payment is required to use the included daily allowance of up to 10 successfully AI-processed pages per account per UTC day.</p>
      <h2>Payment or billing questions</h2>
      <p>If you believe you were charged in error in connection with BatchDoc AI, contact <a href={"mailto:" + email}>{email}</a> with the transaction reference. Do not send card numbers or security codes.</p>
      <h2>Future paid plans</h2>
      <p>If paid plans are introduced after the beta, applicable prices, billing terms, and refund rules will be published before checkout is enabled.</p>
    </section>
  </main>;
}
