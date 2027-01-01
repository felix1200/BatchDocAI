import Link from "next/link";
import type { Metadata, Viewport } from "next";
import JsonLd from "@/components/JsonLd";
import { OG_IMAGE } from "@/lib/seo";
import { getLegalInfo, getSiteUrl, SITE_DESCRIPTION } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: "BatchDoc AI — Batch PDF Invoice & Contract Extraction",
    template: "%s | BatchDoc AI",
  },
  description: SITE_DESCRIPTION,
  applicationName: "BatchDoc AI",
  openGraph: {
    title: "BatchDoc AI — Batch PDF Document Extraction",
    description: SITE_DESCRIPTION,
    siteName: "BatchDoc AI",
    type: "website",
    locale: "en_US",
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "BatchDoc AI — Batch PDF Document Extraction",
    description: SITE_DESCRIPTION,
    images: [OG_IMAGE.url],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#315efb",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const siteUrl = getSiteUrl();
  const legal = getLegalInfo();
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "BatchDoc AI",
      legalName: legal.legalName,
      url: siteUrl,
      logo: `${siteUrl}/icon.svg`,
      email: legal.email,
      address: { "@type": "PostalAddress", streetAddress: legal.address },
      contactPoint: [{
        "@type": "ContactPoint",
        contactType: "customer support",
        email: legal.email,
        availableLanguage: "English",
      }],
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "BatchDoc AI",
      url: siteUrl,
      description: SITE_DESCRIPTION,
      inLanguage: "en",
    },
  ];

  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <JsonLd data={structuredData} />
        <header className="site-header">
          <Link className="brand" href="/">BatchDoc<span>AI</span></Link>
          <nav aria-label="Main navigation">
            <Link href="/#how-it-works">How it works</Link>
            <Link href="/#documents">Documents</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/security">Security</Link>
            <Link href="/contact">Support</Link>
            <Link className="nav-cta" href="/login">Sign in</Link>
          </nav>
        </header>
        <div id="main-content">{children}</div>
        <footer className="site-footer">
          <div className="footer-inner">
            <div className="footer-summary">
              <Link className="brand footer-brand" href="/">BatchDoc<span>AI</span></Link>
              <p>Batch PDF extraction for commercial invoices, purchase orders, and business contracts. Every extracted field requires human review.</p>
            </div>
            <nav aria-label="Footer navigation">
              <Link href="/invoice-data-extraction">Invoice extraction</Link>
              <Link href="/purchase-order-extraction">Purchase order extraction</Link>
              <Link href="/contract-data-extraction">Contract extraction</Link>
              <Link href="/pricing">Pricing</Link>
              <Link href="/security">Security</Link>
              <Link href="/dpa">DPA</Link>
              <Link href="/privacy">Privacy</Link>
              <Link href="/terms">Terms</Link>
              <Link href="/refunds">Refunds</Link>
              <Link href="/contact">Contact</Link>
            </nav>
          </div>
          <div className="footer-bottom">© {new Date().getFullYear()} BatchDoc AI. Review every extracted field before relying on it.</div>
        </footer>
      </body>
    </html>
  );
}
