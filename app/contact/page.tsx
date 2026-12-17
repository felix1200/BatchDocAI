import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact BatchDoc AI for account, billing, privacy, and product support.",
};

export default function ContactPage() {
  const email = process.env.SUPPORT_EMAIL;
  const legalName = process.env.LEGAL_ENTITY_NAME || "BatchDoc AI";
  const address = process.env.BUSINESS_ADDRESS;
  return <main className="dashboard">
    <div className="eyebrow">Support</div>
    <h1>Contact BatchDoc AI</h1>
    <section className="panel">
      <h2>Customer support</h2>
      {email
        ? <p>For account access, billing questions, refunds, data deletion, or technical support, email <a href={"mailto:" + email}>{email}</a>.</p>
        : <p className="notice">Support contact details are being configured. Please check back shortly.</p>}
      <p className="muted">Please do not email passwords, API keys, or full copies of confidential documents. Include only the batch or payment reference needed to identify the issue.</p>
    </section>
    <section className="panel">
      <h2>Business information</h2>
      <p>{legalName}</p>
      {address && <p className="muted">{address}</p>}
    </section>
  </main>;
}
