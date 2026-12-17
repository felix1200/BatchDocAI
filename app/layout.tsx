import Link from "next/link";
import type { Metadata } from "next";
import "./globals.css";

const deploymentHost = process.env.VERCEL_URL;
const siteUrl = process.env.NEXT_PUBLIC_APP_URL || (deploymentHost ? "https://" + deploymentHost : undefined);

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: {
    default: "BatchDoc AI — Batch PDF Invoice & Contract Extraction",
    template: "%s | BatchDoc AI",
  },
  description: "BatchDoc AI helps teams turn batches of commercial invoices, business contracts, and purchase orders into structured data for human review.",
  openGraph: {
    title: "BatchDoc AI — Batch PDF Document Extraction",
    description: "A review-first workflow for turning batches of PDFs into structured business data.",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <Link className="brand" href="/">BatchDoc<span>AI</span></Link>
          <nav>
            <Link href="/#how-it-works">How it works</Link>
            <Link href="/#documents">Documents</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/contact">Support</Link>
            <Link className="nav-cta" href="/login">Sign in</Link>
          </nav>
        </header>
        {children}
        <footer className="site-footer">
          <div>© {new Date().getFullYear()} BatchDoc AI. Review every extracted field before relying on it.</div>
          <nav aria-label="Legal and support links">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/refunds">Refund policy</Link>
            <Link href="/contact">Contact</Link>
          </nav>
        </footer>
      </body>
    </html>
  );
}
