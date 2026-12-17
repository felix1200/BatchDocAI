import { NextResponse } from "next/server";
import { getCreditPacks, isPancakeConfigured } from "@/lib/billing/catalog";
import { isExtractionProviderConfigured } from "@/lib/extraction/provider";
import { isOcrProviderConfigured } from "@/lib/extraction/ocr";

export async function GET() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const billingConfigured = isPancakeConfigured();
  const aiCredentialsConfigured = isExtractionProviderConfigured();
  const aiEnabled = process.env.DOCUMENT_AI_ENABLED === "true" && aiCredentialsConfigured;
  const ocrConfigured = process.env.DOCUMENT_OCR_ENABLED === "true" && isOcrProviderConfigured();
  return NextResponse.json({
    status: configured ? "ready" : "configuration_required",
    service: "batchdoc-ai",
    checks: {
      application: true,
      supabaseEnvironment: configured,
      supabaseAdmin: Boolean(process.env.SUPABASE_SECRET_KEY),
      extractionProviderCredentials: aiCredentialsConfigured,
      extractionProviderEnabled: aiEnabled,
      ocrCredentials: Boolean(process.env.DOCUMENT_OCR_API_KEY),
      ocrEnabled: ocrConfigured,
      billingCredentials: billingConfigured,
      creditPackages: getCreditPacks().length > 0,
      processingMode: "request-driven-resumable",
    },
    note: "AI extraction is request-driven and resumable. OCR is available when its server-side provider is configured and enabled. A permanently running worker is not required; long batches are resumed through bounded requests.",
  }, { status: configured ? 200 : 503 });
}
