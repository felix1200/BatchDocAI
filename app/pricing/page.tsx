import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getCreditPacks } from "@/lib/billing/catalog";
import CreditPacks from "@/components/CreditPacks";

export const metadata: Metadata = {
  title: "Pricing",
  description: "BatchDoc AI credit packages for reviewing and extracting structured data from PDF invoices, contracts, and purchase orders.",
};

export default async function PricingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const packs = getCreditPacks();

  return <main className="dashboard">
    <div className="eyebrow">Simple usage-based pricing</div>
    <h1>Choose a credit package</h1>
    <p className="muted">One credit is currently reserved as the planning unit for one document page. Final processing prices will be confirmed before paid extraction is enabled.</p>
    <CreditPacks packs={packs} signedIn={Boolean(user)} />
    <section className="panel">
      <h2>What credits are for</h2>
      <p className="muted">Credits are intended for paid automated extraction once an AI/OCR provider, per-page cost, accuracy checks, and production processing have been approved. Current selectable-text extraction and deterministic rule suggestions remain free and do not deduct credits.</p>
    </section>
  </main>;
}
