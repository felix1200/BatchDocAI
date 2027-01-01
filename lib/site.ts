export const SITE_NAME = "BatchDoc AI";
export const SITE_DESCRIPTION = "BatchDoc AI turns batches of commercial invoices, purchase orders, and business contracts into structured data for human review, with source-page evidence and Excel, CSV, or JSON exports.";

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined)
    || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined)
    || "http://localhost:3000";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function getLegalInfo() {
  return {
    legalName: process.env.LEGAL_ENTITY_NAME || "YuMuFeng",
    email: process.env.SUPPORT_EMAIL || "yumufeng1219@gmail.com",
    address: process.env.BUSINESS_ADDRESS || "SANDUN HANGZHOU ZHEJIANG",
  };
}
