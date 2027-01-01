import Link from "next/link";
import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { getLegalInfo } from "@/lib/site";

export const metadata: Metadata = createPageMetadata({
  title: "Data Processing Agreement",
  description: "Data Processing Agreement for BatchDoc AI business customers, covering processing purposes, data categories, subprocessors, security, breach notice, and deletion.",
  path: "/dpa",
});

export default function DpaPage() {
  const { legalName, email, address } = getLegalInfo();
  return <main className="dashboard">
    <div className="eyebrow">Legal</div>
    <h1>Data Processing Agreement</h1>
    <p className="section-intro">This Data Processing Agreement (&quot;DPA&quot;) describes how {legalName} processes customer data on behalf of business customers using BatchDoc AI. It is provided for transparency and can be incorporated into a signed customer agreement.</p>
    <p className="muted">Effective date: January 1, 2027</p>

    <section className="panel">
      <h2>1. Roles and scope</h2>
      <p>This DPA applies when a business customer (&quot;Customer&quot;) uploads documents or personal data to BatchDoc AI and {legalName} (&quot;Processor&quot;, &quot;we&quot;, or &quot;us&quot;) processes that data to provide the service. The Customer is the data controller (or equivalent term under applicable law), and we act as its processor or service provider. This DPA does not apply to our own account, security, or billing records that we process as an independent controller.</p>

      <h2>2. Processing instructions</h2>
      <p>We process Customer data only to provide, secure, and support the BatchDoc AI service in accordance with the Customer&apos;s documented instructions and our Terms of Service. We do not sell Customer data, use it for advertising, or use uploaded documents to train our own models. If we are required by law to process data for another purpose, we will notify the Customer where legally permitted.</p>

      <h2>3. Processing details</h2>
      <p>The subject matter, nature, purpose, duration, and categories of processing are described below and in Annex A.</p>
      <table className="legal-table">
        <tbody>
          <tr><th scope="row">Subject matter</th><td>Batch PDF upload, text extraction, optional OCR, AI-assisted field suggestions, human review, and structured export.</td></tr>
          <tr><th scope="row">Duration</th><td>For the term of the Customer&apos;s use of the service, followed by deletion as described in Section 9.</td></tr>
          <tr><th scope="row">Nature and purpose</th><td>Hosting, storing, reading, extracting, structuring, reviewing, exporting, securing, and troubleshooting document data to deliver the service.</td></tr>
          <tr><th scope="row">Data categories</th><td>Account identifiers and email; uploaded PDFs and their contents; extracted page text; OCR output; AI suggestions; corrections and review state; line items; processing and credit records.</td></tr>
          <tr><th scope="row">Data subjects</th><td>Customer personnel and any individuals named in uploaded business documents (for example, contacts, employees, or counterparties).</td></tr>
        </tbody>
      </table>

      <h2>4. Confidentiality</h2>
      <p>We limit access to Customer data to personnel and service providers who need it to operate, secure, or support the service. Personnel with access are bound by confidentiality obligations. We do not access document contents except as needed to provide the service, prevent abuse, or comply with law.</p>

      <h2>5. Security measures</h2>
      <p>We maintain technical and organizational measures appropriate to the risk, including private document storage, row-level security, server-side authorization, short-lived signed access links, access controls for administrative credentials, deletion locks for active processing, and automated retention cleanup. These measures are described on our <Link className="text-link" href="/security">Security and Trust page</Link>.</p>

      <h2>6. Subprocessors</h2>
      <p>The Customer authorizes us to use subprocessors in the following categories: cloud application hosting, database and private file storage, authentication, email delivery, and, when enabled, OCR and AI text-extraction providers. These providers process data only as needed to deliver the service and are subject to confidentiality and data-protection obligations. We do not publicly list individual AI or OCR subprocessors on this page; a current list is available by emailing <a href={`mailto:${email}`}>{email}</a>. We remain responsible for our subprocessors&apos; performance of these obligations. We will provide notice of material subprocessor changes where required by applicable law and give the Customer an opportunity to object.</p>

      <h2>7. Data subject rights and assistance</h2>
      <p>We provide self-serve tools to review, correct, export, and delete document data, and to delete an account and associated data. If a data subject contacts us directly, we will direct the request to the Customer where appropriate. Taking into account the nature of the processing, we will provide reasonable assistance to respond to requests to access, correct, delete, restrict, or port personal data.</p>

      <h2>8. Personal data breach notification</h2>
      <p>We will notify the Customer without undue delay and, where feasible, within 72 hours after becoming aware of a personal data breach affecting Customer data. The notice will include known details about the nature of the breach, affected data, likely consequences, and measures taken or proposed to address it. We will cooperate reasonably with the Customer&apos;s investigation and any legally required notifications.</p>

      <h2>9. Return and deletion</h2>
      <p>Uploaded PDFs and derived document data are automatically deleted after 30 days; cleanup runs daily. The Customer can delete individual batches, all documents, or its account and associated data at any time from the workspace. On termination of the service, we will delete or make available for return the Customer&apos;s document data within 30 days, subject to limited records we are required to retain for billing, security, fraud prevention, or legal compliance. Any retained records will be protected and used only for those purposes.</p>

      <h2>10. Audits and compliance information</h2>
      <p>We will make available information reasonably necessary to demonstrate compliance with this DPA, including the security information published on our website and responses to reasonable written security questionnaires. Where required by applicable law, we will cooperate with audits by the Customer or its regulator, subject to confidentiality, scope, and cost agreements. We do not currently hold SOC 2 or ISO 27001 certifications and do not claim them.</p>

      <h2>11. International transfers</h2>
      <p>Our infrastructure and processing providers may process data in countries other than the Customer&apos;s. Where personal data protected by the GDPR or UK GDPR is transferred internationally, the parties will rely on appropriate safeguards required by applicable law, such as Standard Contractual Clauses, and we will provide the information needed to execute them.</p>

      <h2>12. Liability and order of precedence</h2>
      <p>The limitation of liability and other commercial terms in the Customer&apos;s agreement with us apply to this DPA. If there is a conflict between this DPA and the Terms of Service regarding data protection, this DPA prevails.</p>

      <h2>13. Contact and countersigned copy</h2>
      <p>To request a countersigned DPA, our current subprocessor list, or data protection information, email <a href={`mailto:${email}`}>{email}</a>. Please include the legal name of your organization and the email address associated with your BatchDoc AI account.</p>
      <p className="muted">{legalName} · {address}</p>
    </section>

    <section className="panel">
      <h2>Annex A — Processing details</h2>
      <table className="legal-table">
        <tbody>
          <tr><th scope="row">Categories of data subjects</th><td>Customer users and contacts; individuals referenced in uploaded invoices, purchase orders, and contracts.</td></tr>
          <tr><th scope="row">Categories of personal data</th><td>Names, business contact details, job titles, signature and contact information, and any other personal data contained in uploaded business documents; account email, username, and authentication identifiers.</td></tr>
          <tr><th scope="row">Sensitive data</th><td>The service is not intended for special-category, medical, government-identifier, or payment-card data. Customers must not upload such data.</td></tr>
          <tr><th scope="row">Frequency</th><td>Continuous for the duration of the Customer&apos;s use of the service.</td></tr>
          <tr><th scope="row">Retention</th><td>Document data: automatically deleted after 30 days or earlier on Customer deletion. Account and billing records: for the account lifetime and limited retention as required by law.</td></tr>
        </tbody>
      </table>
    </section>
  </main>;
}
