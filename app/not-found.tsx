import Link from "next/link";

export default function NotFound() {
  return <main className="dashboard">
    <div className="eyebrow">404 · Page not found</div>
    <h1>We could not find that page</h1>
    <p className="section-intro">The link may be outdated, or the page may have moved. Return to the homepage or open your workspace.</p>
    <div className="actions">
      <Link className="button" href="/">Go to homepage</Link>
      <Link className="secondary" href="/dashboard">Open dashboard</Link>
      <Link className="secondary" href="/contact">Contact support</Link>
    </div>
  </main>;
}
