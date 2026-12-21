import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractRuleSuggestions } from "@/lib/document-extraction/rules";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { jobId?: string; fileId?: string };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid extraction request." }, { status: 400 });
  }
  if (typeof body.jobId !== "string" || typeof body.fileId !== "string") {
    return NextResponse.json({ error: "A valid batch and file are required." }, { status: 400 });
  }

  const { data: file } = await supabase.from("document_files")
    .select("id,job_id,user_id,original_filename,page_count,document_type")
    .eq("id", body.fileId).eq("job_id", body.jobId).eq("user_id", user.id).maybeSingle();
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });

  const { data: pages, error: pagesError } = await supabase.from("document_pages")
    .select("page_number,status,extracted_text")
    .eq("file_id", file.id).order("page_number", { ascending: true });
  if (pagesError || !pages || pages.length !== file.page_count || pages.some(p => p.status !== "completed" || typeof p.extracted_text !== "string" || p.extracted_text.trim().length === 0)) {
    return NextResponse.json({ error: "Every page must contain selectable PDF text before field suggestions. A blank or scanned-image page needs OCR before field suggestions." }, { status: 409 });
  }

  const allText = pages.map(p => p.extracted_text || "").join("\n");
  if (allText.length > 1_500_000) return NextResponse.json({ error: "This document has too much extracted text for one rules pass." }, { status: 413 });

  const output = extractRuleSuggestions(file.document_type, pages);
  if (!output) return NextResponse.json({ error: "Choose Invoice, Purchase Order, or Contract as the document type before extracting fields." }, { status: 422 });

  let admin;
  try { admin = createAdminClient(); } catch {
    return NextResponse.json({ error: "Secure field updates are not configured." }, { status: 503 });
  }

  let saved = 0;
  for (const item of output) {
    const { data: existing, error: readError } = await supabase.from("document_extractions")
      .select("id,user_corrected")
      .eq("file_id", file.id).eq("field_key", item.rule.key).maybeSingle();
    if (readError) return NextResponse.json({ error: "Could not read existing extracted fields." }, { status: 500 });
    if (existing?.user_corrected) continue;

    const values = {
      field_value: item.value,
      source_page: item.page,
      evidence: item.evidence,
      confidence: item.value === null ? null : 0.65,
      review_required: true,
    };
    const write = existing
      = await admin.from("document_extractions").update({ ...values, updated_at: new Date().toISOString() }).eq("id", existing.id)
      : await supabase.from("document_extractions").insert({ file_id: file.id, field_key: item.rule.key, ...values });
    if (write.error) return NextResponse.json({ error: "Could not save extracted fields. Please retry." }, { status: 500 });
    saved++;
  }

  return NextResponse.json({
    fileId: file.id,
    documentType: file.document_type,
    fieldsSaved: saved,
    fieldsFound: output.filter(item => item.value !== null).length,
    reviewRequired: true,
    message: "Rule-based suggestions are saved. Verify every value against its page evidence before use; no AI/OCR service was called.",
  });
}
