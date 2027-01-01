import Link from "next/link";

export const metadata = { title: "Payment received", robots: { index: false, follow: false } };

export default function BillingSuccessPage() {
  return <main className="dashboard">
    <section className="panel">
      <div className="eyebrow">Checkout return</div>
      <h1>Thanks — we are confirming your payment.</h1>
      <p className="muted">Your credit balance is updated only after BatchDoc AI receives and verifies Waffo Pancake&apos;s payment notification. This page does not itself grant credits.</p>
      <div className="actions">
        <Link className="button" href="/dashboard">Go to dashboard</Link>
        <Link className="secondary" href="/pricing">View packages</Link>
      </div>
    </section>
  </main>;
}
