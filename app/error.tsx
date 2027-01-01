"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="dashboard">
    <div className="eyebrow">Something went wrong</div>
    <h1>This page could not be loaded</h1>
    <p className="section-intro">An unexpected error interrupted the request. Your uploaded documents are not changed. Try again, or return to your workspace.</p>
    <div className="actions">
      <button className="button" type="button" onClick={() => reset()}>Try again</button>
      <Link className="secondary" href="/dashboard">Open dashboard</Link>
      <Link className="secondary" href="/contact">Contact support</Link>
    </div>
  </main>;
}
