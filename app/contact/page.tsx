import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact BatchDoc AI for account, privacy, and product support.",
};

export default function ContactPage() {
  const email = process.env.SUPPORT_EMAIL || "yumufeng1219@gmail.com";
  const legalName = process.env.LEGAL_ENTITY_NAME || "YuMuFeng";
  const address = process.env.BUSINESS_ADDRESS || "SANDUN HANGZHOU ZHEJIANG";
  return <main className="dashboard">
    <div className="eyebrow">Support</div>
    <h1>Contact BatchDoc AI</h1>
    <section className="panel">
      <h2>Customer support</h2>
      <p>For account access, data deletion, privacy requests, or technical support, email <a href={"mailto:" + email}>{email}</a>.</p>
      <p className="muted">Please do not email passwords, API keys, or full copies of confidential documents. Include only the batch reference needed to identify the issue.</p>
    </section>
    <section className="panel">
      <h2>Business information</h2>
      <p>{legalName}</p>
      <p className="muted">{address}</p>
    </section>
  </main>;
}
