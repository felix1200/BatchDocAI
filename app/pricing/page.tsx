import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getFreePagesRemaining } from "@/lib/free-page-quota";

export const metadata: Metadata = {
  title: "Free Usage",
  description: "Current free usage included with every BatchDoc AI account.",
};

export default async function PricingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: freeLedger } = user
    ? await supabase.from("credit_ledger").select("amount,event_type").eq("user_id", user.id)
        .in("event_type", ["free_trial_reservation", "free_trial_refund"])
    : { data: [] };
  const freePagesUsed = Math.max(0, -((freeLedger || []).reduce((sum, item) => sum + item.amount, 0)));
  const freePagesRemaining = getFreePagesRemaining(freePagesUsed);

  return <main className="dashboard">
    <div className="eyebrow">Free access</div>
    <h1>Use BatchDoc AI for free</h1>
    <p className="muted">BatchDoc AI is currently free to use. Every account includes its first 10 successfully AI-processed PDF pages at no charge. No payment is required.</p>
    {user && <p className="notice">Your remaining free AI allowance: {freePagesRemaining} of 10 pages.</p>}
    <section className="panel">
      <h2>Included at no charge</h2>
      <ul>
        <li>Batch upload of commercial invoices, purchase orders, and business contracts.</li>
        <li>PDF text extraction and scanned-page OCR when the provider is configured.</li>
        <li>Ten successfully AI-processed pages per account, free.</li>
        <li>Human review, field corrections, and CSV, JSON, and XLSX exports.</li>
        <li>Failed or unprocessed pages are not counted as successfully processed free pages.</li>
      </ul>
      <p className="muted">The ten-page allowance is a one-time account-level limit, not a recurring daily allowance. We may add paid plans as the service grows. Any future pricing will be shown clearly before users are asked to pay.</p>
      <div className="actions"><a className="button" href="/login">Open free workspace</a></div>
    </section>
    <section className="panel">
      <h2>Important before uploading</h2>
      <p>AI and OCR results are suggestions and must be checked against the original PDF. Document contents may be sent to the configured third-party AI/OCR providers to perform processing. Do not upload highly sensitive or unauthorized documents.</p>
    </section>
  </main>;
}
