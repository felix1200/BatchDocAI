import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const host = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/api", "/auth"] },
    ...(host ? { sitemap: `${host.replace(/\/$/, "")}/sitemap.xml` } : {}),
  };
}
