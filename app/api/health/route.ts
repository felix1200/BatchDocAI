import { NextResponse } from "next/server";
import { getCreditPacks, isPancakeConfigured } from "@/lib/billing/catalog";
import { isExtractionProviderConfigured } from "@/lib/extraction/provider";

export async function GET() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const billingConfigured = isPancakeConfigured();
  const aiCredentialsConfigured = isExtractionProviderConfigured();
  const aiEnabled = process.env.DOCUMENT_AI_ENABLED === "true" && aiCredentialsConfigured;
  return NextResponse.json({
    status: configured ? "ready" : "configuration_required",
    service: "batchdoc-ai",
    checks: {
      application: true,
      supabaseEnvironment: configured,
      supabaseAdmin: Boolean(process.env.SUPABASE_SECRET_KEY),
      extractionProviderCredentials: aiCredentialsConfigured,
      extractionProviderEnabled: aiEnabled,
      ocr: false,
      billingCredentials: billingConfigured,
      creditPackages: getCreditPacks().length > 0,
      worker: false,
    },
    note: "AI extraction accepts selectable PDF text only. Scanned-page OCR, durable background processing, and paid processing are not enabled.",
  }, { status: configured ? 200 : 503 });
}
