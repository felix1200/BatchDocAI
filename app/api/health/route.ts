import { NextResponse } from "next/server";
import { isExtractionProviderConfigured } from "@/lib/extraction/provider";
import { isOcrProviderConfigured } from "@/lib/extraction/ocr";
import { FREE_AI_PAGES_PER_DAY } from "@/lib/free-page-quota";
import { DOCUMENT_RETENTION_DAYS } from "@/lib/retention";

export async function GET() {
  const supabaseEnvironmentConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
  const supabaseAdminConfigured = Boolean(process.env.SUPABASE_SECRET_KEY);
  const coreReady = supabaseEnvironmentConfigured && supabaseAdminConfigured;

  const freeAccessMode = process.env.BATCHDOC_PAID_LAUNCH_ENABLED !== "true";
  const aiCredentialsConfigured = isExtractionProviderConfigured();
  const aiEnabled = process.env.DOCUMENT_AI_ENABLED === "true" && aiCredentialsConfigured;
  const ocrCredentialsConfigured = isOcrProviderConfigured();
  const ocrEnabled = process.env.DOCUMENT_OCR_ENABLED === "true" && ocrCredentialsConfigured;
  const legalEntity = process.env.LEGAL_ENTITY_NAME;
  const businessAddress = process.env.BUSINESS_ADDRESS;
  const supportEmail = process.env.SUPPORT_EMAIL;
  const legalContactConfigured = Boolean(legalEntity && businessAddress && supportEmail);
  const processingReady = coreReady && aiEnabled && ocrEnabled && legalContactConfigured;
  const launchReady = freeAccessMode && processingReady;

  return NextResponse.json({
    status: coreReady ? "ready" : "degraded",
    service: "batchdoc-ai",
    mode: freeAccessMode ? "free-access" : "billing-enabled",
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
      freeAccessMode,
      launchReady,
      processingReady,
      processingMode: "request-driven-resumable",
      freeAiPagesPerDay: FREE_AI_PAGES_PER_DAY,
      freeAiPagesReset: "daily-utc",
      documentRetentionDays: DOCUMENT_RETENTION_DAYS,
      cleanupCronConfigured: Boolean(process.env.CRON_SECRET),
      paymentsEnabled: !freeAccessMode,
    },
    note: "Environment checks confirm configuration values are present; they do not prove live AI/OCR provider calls succeed. Use synthetic PDFs for acceptance testing. Each account currently receives up to ten successfully AI-processed pages free per UTC day; payment checkout is not currently enabled. Uploaded documents are automatically deleted after 30 days.",
  }, { status: coreReady ? 200 : 503 });
}
