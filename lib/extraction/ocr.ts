export type OcrPageText = { index: number; markdown: string };

export function parseOcrPages(payload: unknown, expectedPages: number): OcrPageText[] {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { pages?: unknown }).pages)) {
    throw new Error("OCR_INVALID_RESPONSE");
  }
  const pages = (payload as { pages: unknown[] }).pages;
  if (pages.length !== expectedPages) throw new Error("OCR_PAGE_COUNT_MISMATCH");

  return pages.map((entry, position) => {
    if (!entry || typeof entry !== "object") throw new Error("OCR_INVALID_PAGE");
    const item = entry as { index?: unknown; markdown?: unknown };
    const index = typeof item.index === "number" && Number.isInteger(item.index) ? item.index : position;
    if (index !== position || typeof item.markdown !== "string") throw new Error("OCR_INVALID_PAGE");
    return { index, markdown: item.markdown.trim() };
  });
}

export function getOcrConfiguration() {
  const enabled = process.env.DOCUMENT_OCR_ENABLED === "true";
  const apiKey = process.env.DOCUMENT_OCR_API_KEY;
  const endpoint = process.env.DOCUMENT_OCR_BASE_URL || "https://api.mistral.ai/v1/ocr";
  const model = process.env.DOCUMENT_OCR_MODEL || "mistral-ocr-latest";
  if (!enabled) return null;
  if (!apiKey || !model) throw new Error("OCR_CONFIGURATION_INCOMPLETE");
  const parsed = new URL(endpoint);
  if (parsed.protocol !== "https:") throw new Error("OCR_ENDPOINT_MUST_USE_HTTPS");
  return { apiKey, endpoint, model };
}

export function isOcrProviderConfigured() {
  try {
    return getOcrConfiguration() !== null;
  } catch {
    return false;
  }
}

export async function requestMistralOcr(
  pdfBytes: Uint8Array,
  expectedPages: number,
  fetchImpl: typeof fetch = fetch,
) {
  const config = getOcrConfiguration();
  if (!config) throw new Error("OCR_PROVIDER_NOT_ENABLED");
  const base64 = Buffer.from(pdfBytes).toString("base64");
  const response = await fetchImpl(config.endpoint, {
    method: "POST",
    headers: {
      Authorization: \`Bearer \${config.apiKey}\`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      document: {
        type: "document_url",
        document_url: \`data:application/pdf;base64,\${base64}\`,
      },
      include_blocks: false,
      include_image_base64: false,
    }),
    signal: AbortSignal.timeout(50_000),
  });
  if (!response.ok) throw new Error(\`OCR_PROVIDER_HTTP_\${response.status}\`);
  return parseOcrPages(await response.json(), expectedPages);
}
