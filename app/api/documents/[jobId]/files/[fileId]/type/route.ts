import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOCUMENT_TYPES, type DocumentType } from "@/lib/document-types";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ jobId: string; fileId: string }> },
) {
  const { jobId, fileId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { documentType?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid document type request." }, { status: 400 });
  }
  if (typeof body.documentType !== "string" || !DOCUMENT_TYPES.includes(body.documentType as DocumentType)) {
    return NextResponse.json({ error: "Choose a valid document type." }, { status: 400 });
  }
  const documentType = body.documentType as DocumentType;

  let admin;
  try { admin = createAdminClient(); } catch {
    return NextResponse.json({ error: "Secure document updates are not configured." }, { status: 503 });
  }

  const { data: file, error: fileError } = await admin.from("document_files")
    .select("id,document_type,status")
    .eq("id", fileId).eq("job_id", jobId).eq("user_id", user.id).maybeSingle();
  if (fileError || !file) return NextResponse.json({ error: "File not found." }, { status: 404 });
  if (file.document_type === documentType) return NextResponse.json({ success: true, documentType });

  if (file.status !== "uploaded") {
    return NextResponse.json({ error: "Document type can only be changed before processing starts." }, { status: 409 });
  }

  const { data: existing, error: extractionError } = await admin.from("document_extractions")
    .select("id").eq("file_id", file.id).limit(1);
  if (extractionError) return NextResponse.json({ error: "Could not verify existing suggestions." }, { status: 500 });
  if (existing?.length) {
    return NextResponse.json({ error: "This file already has field suggestions. Review or remove those suggestions before changing its type." }, { status: 409 });
  }

  const { data: updated, error: updateError } = await admin.from("document_files")
    .update({ document_type: documentType })
    .eq("id", file.id).eq("job_id", jobId).eq("user_id", user.id).eq("status", "uploaded")
    .select("id").maybeSingle();
  if (updateError) return NextResponse.json({ error: "Could not update document type. Please retry." }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "This file can no longer be changed. Refresh and try again." }, { status: 409 });

  return NextResponse.json({ success: true, documentType });
}
