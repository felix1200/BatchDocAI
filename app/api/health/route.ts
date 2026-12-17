import { NextResponse } from "next/server";
import { getCreditPacks, isPancakeConfigured } from "@/lib/billing/catalog";

export async function GET() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const billingConfigured = isPancakeConfigured();
  return NextResponse.json({
    status: configured ? "ready" : "configuration_required",
    service: "batchdoc-ai",
    checks: {
      application: true,
      supabaseEnvironment: configured,
      supabaseAdmin: Boolean(process.env.SUPABASE_SECRET_KEY),
      extractionProvider: false,
      billingCredentials: billingConfigured,
      creditPackages: getCreditPacks().length > 0,
      worker: false,
    },
    note: "Payment credentials and product IDs must be configured and sandbox-tested. AI/OCR extraction and background processing are not enabled.",
  }, { status: configured ? 200 : 503 });
}
