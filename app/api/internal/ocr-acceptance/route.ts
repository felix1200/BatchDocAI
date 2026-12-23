import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestQwenOcr } from "@/lib/extraction/ocr";
import { renderPdfPageToPng } from "@/lib/extraction/pdf-render";
export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(["filedone.ai", "www.hudoig.gov"]);
export async function POST(request: Request) {
  const expected = process.env.OCR_PROVIDER_ACCEPTANCE_TOKEN;
  if (!expected || request.headers.get("authorization") !== "Bearer " + expected) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (process.env.DOCUMENT_OCR_ENABLED !== "true") return NextResponse.json({ error: "OCR disabled" }, { status: 503 });
  let body: { url?: string; pages?: number[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!body.url || !Array.isArray(body.pages) || !body.pages.length || body.pages.length > 3 || body.pages.some(n => !Number.isInteger(n) || n < 1 || n > 100)) return NextResponse.json({ error: "Provide a URL and 1-3 page numbers" }, { status: 400 });
  let sourceUrl: URL;
  try { sourceUrl = new URL(body.url); } catch { return NextResponse.json({ error: "Invalid URL" }, { status: 400 }); }
  if (sourceUrl.protocol !== "https:" || !ALLOWED_HOSTS.has(sourceUrl.hostname)) return NextResponse.json({ error: "Source host not allowed" }, { status: 400 });
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) return NextResponse.json({ error: "Source download failed", status: response.status }, { status: 502 });
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > MAX_PDF_BYTES) return NextResponse.json({ error: "PDF too large" }, { status: 413 });
  const pdfBytes = new Uint8Array(await response.arrayBuffer());
  if (!pdfBytes.length || pdfBytes.length > MAX_PDF_BYTES || new TextDecoder().decode(pdfBytes.slice(0, 5)) !== "%PDF-") return NextResponse.json({ error: "Invalid PDF bytes" }, { status: 400 });
  const admin = createAdminClient();
  const results = [];
  for (const pageNumber of body.pages) {
    let path: string | null = null;
    try {
      const png = await renderPdfPageToPng(pdfBytes, pageNumber);
      path = "ocr-tmp/acceptance/" + crypto.randomUUID() + ".png";
      const { error: uploadError } = await admin.storage.from("private-documents").upload(path, Buffer.from(png), { contentType: "image/png", upsert: false });
      if (uploadError) throw new Error("TEMP_UPLOAD_FAILED");
      const { data: signed, error: signedError } = await admin.storage.from("private-documents").createSignedUrl(path, 300);
      if (signedError || !signed?.signedUrl) throw new Error("SIGNED_URL_FAILED");
      const text = await requestQwenOcr(signed.signedUrl);
      results.push({ pageNumber, text });
    } catch (error) { results.push({ pageNumber, error: error instanceof Error ? error.message : "OCR_FAILED" }); }
    finally { if (path) await admin.storage.from("private-documents").remove([path]); }
  }
  return NextResponse.json({ source: sourceUrl.hostname, bytes: pdfBytes.length, results });
}