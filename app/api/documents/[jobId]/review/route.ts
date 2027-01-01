import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type FieldUpdate = { id: string; value?: string; reviewed?: boolean };
type LineItemUpdate = { id: string; description?: string; quantity?: string; unitPrice?: string; taxRate?: string; amount?: string };

const lineItemColumns: Record<Exclude<keyof LineItemUpdate, "id">, string> = {
  description: "description",
  quantity: "quantity",
  unitPrice: "unit_price",
  taxRate: "tax_rate",
  amount: "amount",
};

export async function PATCH(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { updates?: FieldUpdate[]; lineItemUpdates?: LineItemUpdate[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid review request." }, { status: 400 }); }
  const updates = Array.isArray(body.updates) ? body.updates : [];
  const lineItemUpdates = Array.isArray(body.lineItemUpdates) ? body.lineItemUpdates : [];
  if (updates.length > 2000 || lineItemUpdates.length > 2000) {
    return NextResponse.json({ error: "Too many review updates in one request." }, { status: 400 });
  }
  if (updates.length === 0 && lineItemUpdates.length === 0) {
    return NextResponse.json({ ok: true, updated: 0, lineItemsUpdated: 0 });
  }

  let admin;
  try { admin = createAdminClient(); } catch { return NextResponse.json({ error: "Secure review updates are not configured." }, { status: 503 }); }

  const { data: job } = await admin.from("document_jobs").select("id").eq("id", jobId).eq("user_id", user.id).maybeSingle();
  if (!job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
  const { data: files } = await admin.from("document_files").select("id").eq("job_id", jobId).eq("user_id", user.id);
  const fileIds = (files || []).map(file => file.id);
  if (!fileIds.length) return NextResponse.json({ error: "No documents in this batch." }, { status: 400 });

  if (updates.length) {
    const { data: rows, error: rowsError } = await admin.from("document_extractions").select("id").in("file_id", fileIds);
    if (rowsError) return NextResponse.json({ error: rowsError.message }, { status: 500 });
    const allowed = new Set((rows || []).map(row => row.id));
    if (updates.some(update =>
      !update || typeof update.id !== "string" || !allowed.has(update.id)
      || (update.value !== undefined && typeof update.value !== "string")
      || (update.reviewed !== undefined && typeof update.reviewed !== "boolean")
      || (update.value === undefined && update.reviewed === undefined)
    )) {
      return NextResponse.json({ error: "One or more fields do not belong to this batch." }, { status: 400 });
    }
  }

  if (lineItemUpdates.length) {
    const { data: rows, error: rowsError } = await admin.from("document_line_items").select("id").in("file_id", fileIds);
    if (rowsError) return NextResponse.json({ error: rowsError.message }, { status: 500 });
    const allowed = new Set((rows || []).map(row => row.id));
    if (lineItemUpdates.some(update => {
      if (!update || typeof update.id !== "string" || !allowed.has(update.id)) return true;
      return Object.keys(update).some(key => key !== "id" && !(key in lineItemColumns) && key !== "description" && key !== "quantity" && key !== "unitPrice" && key !== "taxRate" && key !== "amount");
    })) {
      return NextResponse.json({ error: "One or more line items do not belong to this batch." }, { status: 400 });
    }
  }

  const now = new Date().toISOString();
  for (const update of updates) {
    const patch: Record<string, unknown> = { updated_at: now };
    if (typeof update.value === "string") {
      patch.corrected_value = update.value;
      patch.user_corrected = true;
      patch.reviewed = update.reviewed ?? true;
      patch.reviewed_at = now;
    } else if (typeof update.reviewed === "boolean") {
      patch.reviewed = update.reviewed;
      patch.reviewed_at = update.reviewed ? now : null;
    }
    const { error } = await admin.from("document_extractions").update(patch).eq("id", update.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  for (const update of lineItemUpdates) {
    const patch: Record<string, unknown> = { user_corrected: true, updated_at: now };
    for (const key of ["description", "quantity", "unitPrice", "taxRate", "amount"] as const) {
      if (typeof update[key] === "string") patch[lineItemColumns[key]] = update[key];
    }
    const { error } = await admin.from("document_line_items").update(patch).eq("id", update.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, updated: updates.length, lineItemsUpdated: lineItemUpdates.length });
}
