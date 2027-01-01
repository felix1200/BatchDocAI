import Link from "next/link";
import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { getLegalInfo } from "@/lib/site";

export const metadata: Metadata = createPageMetadata({
  title: "Contact & Support",
  description: "Contact BatchDoc AI for account access, data deletion, privacy requests, DPA requests, security reports, and product support.",
  path: "/contact",
});

export default function ContactPage() {
  const { email, legalName, address } = getLegalInfo();
  return <main className="dashboard">
    <div className="eyebrow">Support</div>
    <h1>Contact BatchDoc AI</h1>
    <section className="panel">
      <h2>Customer support</h2>
      <p>For account access, data deletion, privacy requests, DPA or subprocessor requests, security reports, or technical support, email <a href={"mailto:" + email}>{email}</a>.</p>
      <p className="muted">Please do not email passwords, API keys, or full copies of confidential documents. Include only the batch reference needed to identify the issue.</p>
      <p className="muted">You can also delete documents or your account directly in your <Link className="text-link" href="/dashboard#data-privacy">workspace</Link>.</p>
    </section>
    <section className="panel">
      <h2>Business information</h2>
      <p>{legalName}</p>
      <p className="muted">{address}</p>
      <p className="muted"><Link className="text-link" href="/security">Security and Trust</Link> · <Link className="text-link" href="/dpa">Data Processing Agreement</Link> · <Link className="text-link" href="/privacy">Privacy Policy</Link></p>
    </section>
  </main>;
}
