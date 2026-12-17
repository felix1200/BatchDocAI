import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const host = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : null);
  if (!host) return [];
  const base = host.replace(/\/$/, "");
  return [
    { url: base, changeFrequency: "weekly", priority: 1 },
    { url: base + "/pricing", changeFrequency: "monthly", priority: 0.7 },
    { url: base + "/invoice-data-extraction", changeFrequency: "monthly", priority: 0.8 },
    { url: base + "/contract-data-extraction", changeFrequency: "monthly", priority: 0.8 },
    { url: base + "/purchase-order-extraction", changeFrequency: "monthly", priority: 0.8 },
    { url: base + "/privacy", changeFrequency: "yearly", priority: 0.3 },
    { url: base + "/terms", changeFrequency: "yearly", priority: 0.3 },
    { url: base + "/refunds", changeFrequency: "yearly", priority: 0.3 },
    { url: base + "/contact", changeFrequency: "yearly", priority: 0.4 },
  ];
}
