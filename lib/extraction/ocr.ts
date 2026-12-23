export function parseQwenOcrText(payload: unknown): string {
  if (!payload || typeof payload !== "object") throw new Error("OCR_INVALID_RESPONSE");

  const response = payload as {
    choices?: Array<{
      message?: {
        content?: unknown;
        ocr_result?: { processed_text?: unknown };
        processed_text?: unknown;
      };
    }>;
  };
  const message = response.choices?.[0]?.message;
  const processedText = message?.ocr_result?.processed_text ?? message?.processed_text;
  if (typeof processedText === "string" && processedText.trim()) return processedText.trim();

  const content = message?.content;
  if (typeof content === "string" && content.trim()) return content.trim();
  if (Array.isArray(content)) {
    const text = content
      .map(part => {
        if (!part || typeof part !== "object") return "";
        const item = part as { text?: unknown; content?: unknown };
        if (typeof item.text === "string") return item.text;
        if (typeof item.content === "string") return item.content;
        return "";
      })
      .filter(Boolean)
      .join("\n")
      .trim();
    if (text) return text;
  }

  throw new Error("OCR_INVALID_RESPONSE");
}

export function getOcrConfiguration() {
  const enabled = process.env.DOCUMENT_OCR_ENABLED === "true";
  if (!enabled) return null;

  const apiKey = process.env.DOCUMENT_OCR_API_KEY;
  const configuredBaseUrl = process.env.DOCUMENT_OCR_BASE_URL;
  const model = process.env.DOCUMENT_OCR_MODEL || "qwen3.5-ocr";
  if (!apiKey || !configuredBaseUrl) throw new Error("OCR_CONFIGURATION_INCOMPLETE");

  const baseUrl = configuredBaseUrl.replace(/\/+$/, "");
  const endpoint = baseUrl.endsWith("/chat/completions")
    ? baseUrl
    : baseUrl + "/chat/completions";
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
  signedImageUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const config = getOcrConfiguration();
  if (!config) throw new Error("OCR_PROVIDER_NOT_ENABLED");
  if (new URL(signedImageUrl).protocol !== "https:") throw new Error("OCR_IMAGE_URL_MUST_USE_HTTPS");

  const response = await fetchImpl(config.endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + config.apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: signedImageUrl },
            min_pixels: 3072,
            max_pixels: 8388608,
          },
        ],
      }],
    }),
    signal: AbortSignal.timeout(50_000),
  });

  if (!response.ok) await providerHttpError(response);
  return parseQwenOcrText(await response.json());
}
