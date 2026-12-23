export function parseQwenOcrText(payload: unknown): string {
  if (!payload || typeof payload !== "object") throw new Error("OCR_INVALID_RESPONSE");

  const response = payload as {
    output?: unknown;
    output_text?: unknown;
  };

  let fallbackText: string | null = null;
  if (Array.isArray(response.output)) {
    for (const item of response.output) {
      if (!item || typeof item !== "object") continue;
      const content = (item as { content?: unknown }).content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        if (!part || typeof part !== "object") continue;
        const entry = part as { ocr_result?: unknown; text?: unknown };
        if (typeof entry.ocr_result === "string") return entry.ocr_result.trim();
        if (entry.ocr_result && typeof entry.ocr_result === "object") {
          return JSON.stringify(entry.ocr_result);
        }
        if (fallbackText === null && typeof entry.text === "string") fallbackText = entry.text.trim();
      }
    }
  }

  if (fallbackText !== null) return fallbackText;
  if (typeof response.output_text === "string") return response.output_text.trim();
  throw new Error("OCR_INVALID_RESPONSE");
}

export function getOcrConfiguration() {
  const enabled = process.env.DOCUMENT_OCR_ENABLED === "true";
  if (!enabled) return null;

  const apiKey = process.env.DOCUMENT_OCR_API_KEY;
  const configuredEndpoint = process.env.DOCUMENT_OCR_BASE_URL;
  const model = process.env.DOCUMENT_OCR_MODEL || "qwen3.5-ocr";
  if (!apiKey || !configuredEndpoint) throw new Error("OCR_CONFIGURATION_INCOMPLETE");

  const baseUrl = configuredEndpoint.replace(/\/+$/, "");
  const endpoint = baseUrl.endsWith("/responses") ? baseUrl : baseUrl + "/responses";
  if (new URL(endpoint).protocol !== "https:") throw new Error("OCR_ENDPOINT_MUST_USE_HTTPS");
  return { apiKey, endpoint, model };
}

export function isOcrProviderConfigured() {
  try { return getOcrConfiguration() !== null; } catch { return false; }
}

async function providerHttpError(response: Response): Promise<never> {
  const raw = await response.text().catch(() => "");
  let code = "UNKNOWN";
  let message = "";
  let requestId = "";
  try {
    const payload = JSON.parse(raw) as {
      code?: unknown;
      message?: unknown;
      request_id?: unknown;
      error?: { code?: unknown; message?: unknown; type?: unknown };
    };
    const candidateCode = payload.code ?? payload.error?.code ?? payload.error?.type;
    if (typeof candidateCode === "string") code = candidateCode;
    const candidateMessage = payload.message ?? payload.error?.message;
    if (typeof candidateMessage === "string") message = candidateMessage;
    if (typeof payload.request_id === "string") requestId = payload.request_id;
  } catch {
    // Do not expose or log an unstructured provider response body.
  }
  const safe = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  throw new Error(
    "OCR_PROVIDER_HTTP_" + response.status +
    "_CODE_" + safe(code) +
    (message ? "_MESSAGE_" + safe(message) : "") +
    (requestId ? "_REQUEST_" + safe(requestId) : "")
  );
}

export async function requestQwenOcr(
  signedPdfUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const config = getOcrConfiguration();
  if (!config) throw new Error("OCR_PROVIDER_NOT_ENABLED");
  if (new URL(signedPdfUrl).protocol !== "https:") throw new Error("OCR_FILE_URL_MUST_USE_HTTPS");

  const response = await fetchImpl(config.endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + config.apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      input: [{
        role: "user",
        content: [
          { type: "input_file", file_url: signedPdfUrl },
          {
            type: "input_text",
            text: "Read all text from this single-page PDF. Preserve invoice numbers, dates, currency symbols, decimal points, line items, and table content. Do not guess missing or unreadable values.",
          },
        ],
      }],
      ocr_options: { task: "document_parsing" },
    }),
    signal: AbortSignal.timeout(50_000),
  });

  if (!response.ok) await providerHttpError(response);
  return parseQwenOcrText(await response.json());
}
