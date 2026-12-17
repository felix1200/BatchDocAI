import { NextResponse } from "next/server";
import { getCreditPacks, isPancakeConfigured } from "@/lib/billing/catalog";
import { isExtractionProviderConfigured } from "@/lib/extraction/provider";
import { isOcrProviderConfigured } from "@/lib/extraction/ocr";

export async function GET() {
  const supabaseEnvironmentConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
  const supabaseAdminConfigured = Boolean(process.env.SUPABASE_SECRET_KEY);
  const coreReady = supabaseEnvironmentConfigured && supabaseAdminConfigured;

  const billingConfigured = isPancakeConfigured();
  const aiCredentialsConfigured = isExtractionProviderConfigured();
  const aiEnabled = process.env.DOCUMENT_AI_ENABLED === "true" && aiCredentialsConfigured;
  const ocrCredentialsConfigured = isOcrProviderConfigured();
  const ocrEnabled = process.env.DOCUMENT_OCR_ENABLED === "true" && ocrCredentialsConfigured;
  const legalContactConfigured = Boolean(
    process.env.SUPPORT_EMAIL && process.env.LEGAL_ENTITY_NAME && process.env.BUSINESS_ADDRESS
  );
  const packageCount = getCreditPacks().length;
  const launchReady = coreReady && billingConfigured && packageCount === 3 &&
    aiEnabled && ocrEnabled && legalContactConfigured;

  return NextResponse.json({
    status: coreReady ? "ready" : "degraded",
    service: "batchdoc-ai",
    checks: {
      application: true,
      supabaseEnvironment: supabaseEnvironmentConfigured,
      supabaseAdmin: supabaseAdminConfigured,
      coreReady,
      extractionProviderCredentials: aiCredentialsConfigured,
      extractionProviderEnabled: aiEnabled,
      aiExtractionReady: coreReady && aiEnabled,
      ocrCredentials: Boolean(process.env.DOCUMENT_OCR_API_KEY),
      ocrEnabled,
      ocrReady: coreReady && ocrEnabled,
      billingCredentials: billingConfigured,
      creditPackages: packageCount === 3,
      legalContactConfigured,
      launchReady,
      processingMode: "request-driven-resumable",
    },
    note: "coreReady confirms the application and server-side Supabase configuration are present. aiExtractionReady and ocrReady confirm required environment values are present; they do not prove live provider calls have passed. launchReady also includes billing and legal configuration. Complete the production acceptance checklist before serving customers.",
  }, { status: coreReady ? 200 : 503 });
}
