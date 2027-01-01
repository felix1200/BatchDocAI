import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { FREE_AI_PAGES_PER_DAY, getFreePagesRemaining, getStartOfUtcDayIso } from "@/lib/free-page-quota";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Free Usage",
  description: "BatchDoc AI is free to use: every account receives up to 10 successfully AI-processed PDF pages per UTC day, with no payment required.",
  path: "/pricing",
});

export default async function PricingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: freeLedger } = user
    ? await supabase.from("credit_ledger").select("amount,event_type").eq("user_id", user.id)
        .in("event_type", ["free_trial_reservation", "free_trial_refund"])
        .gte("created_at", getStartOfUtcDayIso())
    : { data: [] };
  const freePagesUsed = Math.max(0, -((freeLedger || []).reduce((sum, item) => sum + item.amount, 0)));
  const freePagesRemaining = getFreePagesRemaining(freePagesUsed);

  return <main className="dashboard">
    <div className="eyebrow">Free access</div>
    <h1>Use BatchDoc AI for free</h1>
    <p className="muted">BatchDoc AI is currently free to use. Every account includes up to {FREE_AI_PAGES_PER_DAY} successfully AI-processed PDF pages per day at no charge. No payment is required.</p>
    {user && <p className="notice">Your remaining free AI allowance today: {freePagesRemaining} of {FREE_AI_PAGES_PER_DAY} pages. The allowance resets at 00:00 UTC.</p>}
    <section className="panel">
      <h2>Included at no charge</h2>
      <ul>
        <li>Batch upload of commercial invoices, purchase orders, and business contracts.</li>
        <li>PDF text extraction and scanned-page OCR when the provider is configured.</li>
        <li>Up to {FREE_AI_PAGES_PER_DAY} successfully AI-processed pages per account per day, free.</li>
        <li>Human review, field corrections, invoice line items, duplicate warnings, and Excel, CSV, and JSON exports.</li>
        <li>Failed or unprocessed pages are not counted as successfully processed free pages.</li>
      </ul>
      <p className="muted">The free AI allowance is a daily allowance that resets at 00:00 UTC. Unused pages do not roll over. We may add paid plans as the service grows; any future pricing will be shown clearly before users are asked to pay.</p>
      <div className="actions"><a className="button" href="/login">Open free workspace</a></div>
    </section>
    <section className="panel">
      <h2>Privacy and retention</h2>
      <p>Uploaded files are stored privately and automatically deleted after 30 days. You can delete any batch, delete all documents, or delete your account from your dashboard. AI and OCR results are suggestions and must be checked against the original PDF. Do not upload highly sensitive or unauthorized documents.</p>
      <p className="muted"><Link className="text-link" href="/security">Security and trust</Link> · <Link className="text-link" href="/dpa">Data Processing Agreement</Link></p>
    </section>
  </main>;
}
