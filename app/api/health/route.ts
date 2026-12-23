import { NextResponse } from "next/server";
import { isExtractionProviderConfigured } from "@/lib/extraction/provider";
import { isOcrProviderConfigured } from "@/lib/extraction/ocr";

export async function GET() {
  const supabaseEnvironmentConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
  const supabaseAdminConfigured = Boolean(process.env.SUPABASE_SECRET_KEY);
  const coreReady = supabaseEnvironmentConfigured && supabaseAdminConfigured;

  const betaMode = process.env.BATCHDOC_BETA_MODE !== "false";
  const aiCredentialsConfigured = isExtractionProviderConfigured();
  const aiEnabled = process.env.DOCUMENT_AI_ENABLED === "true" && aiCredentialsConfigured;
  const ocrCredentialsConfigured = isOcrProviderConfigured();
  const ocrEnabled = process.env.DOCUMENT_OCR_ENABLED === "true" && ocrCredentialsConfigured;
  const legalEntity = process.env.LEGAL_ENTITY_NAME || "YuMuFeng";
  const businessAddress = process.env.BUSINESS_ADDRESS || "SANDUN HANGZHOU ZHEJIANG";
  const supportEmail = process.env.SUPPORT_EMAIL || "yumufeng1219@gmail.com";
  const legalContactConfigured = Boolean(legalEntity && businessAddress && supportEmail);
  const processingReady = coreReady && aiEnabled && ocrEnabled && legalContactConfigured;
  const launchReady = betaMode ? processingReady : processingReady && false;

  return NextResponse.json({
    status: coreReady ? "ready" : "degraded",
    service: "batchdoc-ai",
    mode: betaMode ? "free-beta" : "billing-enabled",
    checks: {
      application: true,
      supabaseEnvironment: supabaseEnvironmentConfigured,
      supabaseAdmin: supabaseAdminConfigured,
      coreReady,
      extractionProviderCredentials: aiCredentialsConfigured,
      extractionProviderEnabled: aiEnabled,
      aiExtractionReady: coreReady && aiEnabled,
      ocrCredentials: ocrCredentialsConfigured,
      ocrEnabled,
      ocrReady: coreReady && ocrEnabled,
      legalContactConfigured,
      betaMode,
      launchReady,
      processingReady,
      processingMode: "request-driven-resumable",
      betaFreePagesPerAccount: 2,
      paymentsEnabled: !betaMode,
    },
    note: "Environment checks confirm configuration values are present; they do not prove live AI/OCR provider calls succeed. Use synthetic PDFs for acceptance testing. Free beta includes the first two successfully AI-processed pages per account; payment checkout is disabled.",
  }, { status: coreReady ? 200 : 503 });
}
