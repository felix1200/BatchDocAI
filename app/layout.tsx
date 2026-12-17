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
          <a className="brand" href="/">BatchDoc<span>AI</span></a>
          <nav>
            <a href="/#how-it-works">How it works</a>
            <a href="/#documents">Documents</a>
            <a href="/pricing">Pricing</a>
            <a href="/contact">Support</a>
            <a className="nav-cta" href="/login">Sign in</a>
          </nav>
        </header>
        {children}
        <footer className="site-footer">
          <div>© {new Date().getFullYear()} BatchDoc AI. Review every extracted field before relying on it.</div>
          <nav aria-label="Legal and support links">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="/refunds">Refund policy</a>
            <a href="/contact">Contact</a>
          </nav>
        </footer>
      </body>
    </html>
  );
}
