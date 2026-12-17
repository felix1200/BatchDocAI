"use client";

import { useState } from "react";
import Link from "next/link";
import type { CreditPack } from "@/lib/billing/catalog";

function formatPrice(amountMinor: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amountMinor / 100);
}

export default function CreditPacks({ packs, signedIn, debt = 0, checkoutEnabled = false }: { packs: CreditPack[]; signedIn: boolean; debt?: number; checkoutEnabled?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function purchase(packCode: string) {
    setBusy(packCode);
    setError("");
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packCode }),
      });
      const result = await response.json();
      if (!response.ok || typeof result.checkoutUrl !== "string") {
        throw new Error(result.error || "Checkout could not be started.");
      }
      window.location.assign(result.checkoutUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Checkout could not be started.");
      setBusy(null);
    }
  }

  if (!packs.length) {
    return <div className="panel">
      <h2>Credit packages are being configured</h2>
      <p className="muted">The payment flow is being connected to Waffo Pancake. Credit purchases will appear here after the store products and server credentials are configured.</p>
    </div>;
  }

  return <>
    <div className="pricing-grid">
      {packs.map(pack => <article className="pricing-card" key={pack.code}>
        <div className="eyebrow">{pack.name}</div>
        <h2>{formatPrice(pack.amountMinor)}</h2>
        <strong>{pack.credits.toLocaleString("en-US")} credits</strong>
        <p className="muted">{pack.description}</p>
        {signedIn && checkoutEnabled
          ? <button className="button pricing-button" type="button" disabled={busy !== null} onClick={() => purchase(pack.code)}>{busy === pack.code ? "Opening checkout…" : "Buy credits"}</button>
          : signedIn
            ? <button className="button pricing-button" type="button" disabled>Checkout configuration pending</button>
            : <Link className="button pricing-button" href="/login">Sign in to buy</Link>}
      </article>)}
    </div>
    {error && <p className="notice" role="alert">{error}</p>}
    {checkoutEnabled
      ? <p className="notice">Credits are added only after a verified Waffo Pancake payment notification. Returning from checkout alone does not add credits.</p>
      : <p className="notice">Checkout is not available until the Waffo merchant credentials and product settings are configured.</p>}
    {debt > 0 && <p className="notice">Your account currently has an outstanding adjustment of {debt} credits. New purchases first repay this amount; only the remaining credits become available to spend.</p>}
  </>;
}
