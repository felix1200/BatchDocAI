import { NextResponse } from "next/server";

export async function GET() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return NextResponse.json({
    status: configured ? "ready" : "configuration_required",
    service: "batchdoc-ai",
    checks: { application: true, supabaseEnvironment: configured, extractionProvider: false, billing: false, worker: false },
    note: "Extraction, billing, and background processing are intentionally disabled until their integrations are configured.",
  }, { status: configured ? 200 : 503 });
}
