import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getCreditPacks } from "@/lib/billing/catalog";
import CreditPacks from "@/components/CreditPacks";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Usage-based credit packages for BatchDoc AI PDF invoice, contract, and purchase order extraction.",
};

export default async function PricingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const packs = getCreditPacks();

  return <main className="dashboard">
    <div className="eyebrow">Usage-based pricing</div>
    <h1>Choose a credit package</h1>
    <p className="muted">One credit is used for each page successfully processed by AI field extraction. Credits are reserved before a batch starts and only completed pages are charged. Credits for failed or unprocessed pages are returned automatically.</p>
    <CreditPacks packs={packs} signedIn={Boolean(user)} />
    {!packs.length && <p className="notice">Credit packages are being configured. Please check back shortly.</p>}
    <section className="panel">
      <h2>What uses credits?</h2>
      <ul>
        <li>PDF upload: free.</li>
        <li>Selectable PDF text extraction: free.</li>
        <li>Scanned-page OCR preparation: no BatchDoc credits deducted; third-party OCR provider usage may have separate costs to BatchDoc.</li>
        <li>AI field extraction: one credit per successfully completed page.</li>
        <li>Exports and manual review: free.</li>
      </ul>
      <p className="muted">All AI-generated values require human review. Package prices and credit quantities are displayed before checkout.</p>
    </section>
  </main>;
}
