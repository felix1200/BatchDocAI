import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createXlsx } from "@/lib/export/xlsx";
import { createCsv } from "@/lib/export/csv";
import { createSummaryRows, SUMMARY_COLUMNS, createLabelValueExport } from "@/lib/export/summary";

export const runtime = "nodejs";

type ExportField = {
  field_key: string;
  field_value: unknown;
  source_page: number | null;
  evidence: string | null;
  confidence: number | null;
  review_required: boolean;
  user_corrected: boolean;
  corrected_value: unknown;
};

type ExportFile = {
  original_filename: string;
  document_type: string | null;
  document_extractions: ExportField[] | null;
};

function valueOf(row: ExportField): unknown {
  return row.user_corrected && row.corrected_value !== null && row.corrected_value !== undefined
    ? row.corrected_value
    : row.field_value;
}

function toCellValue(value: unknown): string | number | boolean | null | undefined {
  if (value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return JSON.stringify(value);
}

export async function GET(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const { data: job } = await supabase.from("document_jobs")
    .select("id").eq("id", jobId).eq("user_id", user.id).maybeSingle();
  if (!job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

  const { data: files, error } = await supabase.from("document_files")
    .select("original_filename,document_type,document_extractions(field_key,field_value,source_page,evidence,confidence,review_required,user_corrected,corrected_value)")
    .eq("job_id", jobId).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const typedFiles = (files || []) as unknown as ExportFile[];
  const rows: Array<Record<string, unknown>> = typedFiles.flatMap(file =>
    (file.document_extractions || []).map(field => ({
      filename: file.original_filename,
      field: field.field_key,
      value: valueOf(field),
      source_page: field.source_page,
      evidence: field.evidence,
      confidence: field.confidence,
      review_required: field.review_required,
    }))
  );

  const queryParams = new URL(request.url).searchParams;
  const format = queryParams.get("format") || "csv";
  const view = queryParams.get("view") || "labels";
  const summary = view === "summary";
  const detailed = view === "details";
  const labelValue = view === "labels";
  const labelSheet = labelValue ? createLabelValueExport(typedFiles) : null;
  const summaryRows = summary ? createSummaryRows(typedFiles) : null;
  const headers: string[] = labelSheet
    ? labelSheet.headers
    : summary
      ? [...SUMMARY_COLUMNS]
      : ["filename", "field", "value", "source_page", "evidence", "confidence", "review_required"];
  const rowsByKey: Array<Record<string, unknown>> = summary
    ? (summaryRows || []) as unknown as Array<Record<string, unknown>>
    : rows;
  const matrix: Array<Array<string | number | boolean | null | undefined>> = labelSheet
    ? labelSheet.rows
    : rowsByKey.map(row => headers.map(key => toCellValue(row[key]) ?? ""));
  const suffix = summary ? "-summary" : detailed ? "-details" : "";

  if (format === "xlsx") {
    const workbook = createXlsx(headers, matrix);
    return new NextResponse(new Uint8Array(workbook), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="batchdoc-${jobId}${suffix}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (format === "json") {
    const jsonRows = labelSheet
      ? labelSheet.rows.map(row => Object.fromEntries(labelSheet.headers.map((header, index) => [header, row[index]])))
      : rowsByKey;
    return new NextResponse(JSON.stringify({ jobId, view, rows: jsonRows }, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="batchdoc-${jobId}${suffix}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (format !== "csv") return NextResponse.json({ error: "Supported formats are csv, xlsx, and json." }, { status: 400 });
  const csv = createCsv(headers, matrix);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="batchdoc-${jobId}${suffix}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
