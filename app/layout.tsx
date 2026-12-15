import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL) : undefined,
  title: {
    default: "BatchDoc AI — Batch PDF Invoice & Contract Extraction",
    template: "%s | BatchDoc AI",
  },
  description: "Extract structured data from batches of commercial invoices, business contracts, and purchase orders. Review evidence and export to Excel, CSV, or JSON.",
  openGraph: {
    title: "BatchDoc AI — Batch PDF Document Extraction",
    description: "Turn batches of PDFs into structured, reviewable business data.",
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
          <nav><a href="/#how-it-works">How it works</a><a href="/#documents">Documents</a><a className="nav-cta" href="/login">Sign in</a></nav>
        </header>
        {children}
        <footer className="site-footer">© {new Date().getFullYear()} BatchDoc AI. Review every extracted field before relying on it.</footer>
      </body>
    </html>
  );
}
