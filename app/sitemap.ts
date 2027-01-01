import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getSiteUrl();
  const lastModified = new Date();
  return [
    { url: base, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/invoice-data-extraction`, lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/purchase-order-extraction`, lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/contract-data-extraction`, lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/pricing`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/security`, lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/dpa`, lastModified, changeFrequency: "yearly", priority: 0.4 },
    { url: `${base}/privacy`, lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/terms`, lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/refunds`, lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/contact`, lastModified, changeFrequency: "yearly", priority: 0.4 },
  ];
}
