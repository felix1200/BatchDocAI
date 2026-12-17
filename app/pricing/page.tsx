import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getCreditPacks, isPancakeConfigured } from "@/lib/billing/catalog";
import CreditPacks from "@/components/CreditPacks";
import { getFreePagesRemaining } from "@/lib/free-page-quota";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Two free AI-processed PDF pages per account, then simple pay-as-you-go credits for invoice, contract, and purchase order extraction.",
};

export default async function PricingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const packs = getCreditPacks();
  const checkoutEnabled = isPancakeConfigured();
  const { data: account } = user
    ? await supabase.from("credit_accounts").select("debt").eq("user_id", user.id).maybeSingle()
    : { data: null };
  const { data: freeLedger } = user
    ? await supabase.from("credit_ledger").select("amount,event_type").eq("user_id", user.id)
        .in("event_type", ["free_trial_reservation", "free_trial_refund"])
    : { data: [] };
  const freePagesUsed = Math.max(0, -((freeLedger || []).reduce((sum, item) => sum + item.amount, 0)));
  const freePagesRemaining = getFreePagesRemaining(freePagesUsed);

  return <main className="dashboard">
    <div className="eyebrow">Usage-based pricing</div>
    <h1>Simple, page-based pricing</h1>
    <p className="muted">Every account gets 2 free pages of AI field extraction. After those pages, each successfully AI-processed page costs 1 credit. Credits are reserved before processing, and failed or unprocessed pages are refunded automatically.</p>
    {user && <p className="notice">Your free allowance: {freePagesRemaining} of 2 pages remaining.</p>}
    <CreditPacks packs={packs} signedIn={Boolean(user)} debt={account?.debt ?? 0} checkoutEnabled={checkoutEnabled} />
    {!packs.length && <p className="notice">Credit packages are being configured. Please check back shortly.</p>}
    <section className="panel">
      <h2>What uses credits?</h2>
      <ul>
        <li>First 2 successfully AI-processed pages per account: free.</li>
        <li>Additional AI field extraction: 1 credit per successfully processed page.</li>
        <li>PDF upload and selectable-text extraction: free.</li>
        <li>Scanned-page OCR: no BatchDoc credits deducted; third-party OCR provider usage may have separate costs to BatchDoc.</li>
        <li>Manual review and exports: free.</li>
      </ul>
      <p className="muted">All AI-generated values require human review. Package prices and credit quantities are displayed before checkout.</p>
    </section>
  </main>;
}
