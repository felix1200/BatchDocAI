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
  const legalContactConfigured = Boolean(process.env.SUPPORT_EMAIL && process.env.LEGAL_ENTITY_NAME && process.env.BUSINESS_ADDRESS);
  const packageCount = getCreditPacks().length;
  const launchReady = configured && Boolean(process.env.SUPABASE_SECRET_KEY) && billingConfigured &&
    packageCount === 3 && aiEnabled && ocrConfigured && legalContactConfigured;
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
      creditPackages: packageCount === 3,
      legalContactConfigured,
      launchReady,
      processingMode: "request-driven-resumable",
    },
    note: "launchReady confirms required environment values are present; it does not prove provider keys, live checkout, OCR, or AI calls have passed end-to-end tests. Complete the production acceptance checklist before serving customers."
  }, { status: configured ? 200 : 503 });
}
