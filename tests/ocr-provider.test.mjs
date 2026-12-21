import test from "node:test";
import assert from "node:assert/strict";
import {
  getOcrConfiguration,
  parseQwenOcrText,
  requestQwenOcr,
} from "../lib/extraction/ocr.ts";

function withOcrEnv(values, run) {
  const keys = [
    "DOCUMENT_OCR_ENABLED",
    "DOCUMENT_OCR_API_KEY",
    "DOCUMENT_OCR_BASE_URL",
    "DOCUMENT_OCR_MODEL",
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) {
    if (Object.hasOwn(values, key)) process.env[key] = values[key];
    else delete process.env[key];
  }
  const restore = () => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  };
  try {
    const result = run();
    if (result && typeof result.then === "function") return result.finally(restore);
    restore();
    return result;
  } catch (error) {
    restore();
    throw error;
  }
}

test("reads the Qwen OCR custom result from a Responses API payload", () => {
  const result = parseQwenOcrText({
    output: [{
      type: "message",
      content: [{
        type: "custom",
        ocr_result: " Invoice # 100 \nTotal: $120.00 ",
      }],
    }],
  });
  assert.equal(result, "Invoice # 100 \nTotal: $120.00");
});

test("supports the standard output_text fallback", () => {
  assert.equal(parseQwenOcrText({ output_text: " Invoice text " }), "Invoice text");
});

test("rejects a response without an OCR result", () => {
  assert.throws(() => parseQwenOcrText({ output: [] }), /OCR_INVALID_RESPONSE/);
});

test("builds the regional Responses endpoint and defaults the model", async () => {
  await withOcrEnv({
    DOCUMENT_OCR_ENABLED: "true",
    DOCUMENT_OCR_API_KEY: "test-key",
    DOCUMENT_OCR_BASE_URL: "https://workspace.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/",
  }, () => {
    assert.deepEqual(getOcrConfiguration(), {
      apiKey: "test-key",
      endpoint: "https://workspace.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/responses",
      model: "qwen3.5-ocr",
    });
  });
});

test("sends a one-page PDF URL to Qwen using the Responses API", async () => {
  await withOcrEnv({
    DOCUMENT_OCR_ENABLED: "true",
    DOCUMENT_OCR_API_KEY: "test-key",
    DOCUMENT_OCR_BASE_URL: "https://workspace.example.com/compatible-mode/v1",
    DOCUMENT_OCR_MODEL: "qwen3.5-ocr",
  }, async () => {
    let requestUrl;
    let requestOptions;
    const fetchMock = async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return new Response(JSON.stringify({
        output: [{ content: [{ type: "custom", ocr_result: "Invoice 123\nTotal USD 75.00" }] }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };

    const text = await requestQwenOcr("https://storage.example.com/signed/one-page.pdf?token=temporary", fetchMock);
    assert.equal(text, "Invoice 123\nTotal USD 75.00");
    assert.equal(requestUrl, "https://workspace.example.com/compatible-mode/v1/responses");
    assert.equal(requestOptions.method, "POST");
    assert.equal(requestOptions.headers.Authorization, "Bearer test-key");
    const body = JSON.parse(requestOptions.body);
    assert.equal(body.model, "qwen3.5-ocr");
    assert.equal(body.ocr_options.task, "document_parsing");
    assert.equal(body.input[0].content[0].file_url, "https://storage.example.com/signed/one-page.pdf?token=temporary");
  });
});

test("rejects non-HTTPS OCR endpoints and file URLs", async () => {
  withOcrEnv({
    DOCUMENT_OCR_ENABLED: "true",
    DOCUMENT_OCR_API_KEY: "test-key",
    DOCUMENT_OCR_BASE_URL: "http://workspace.example.com/v1",
  }, () => {
    assert.throws(() => getOcrConfiguration(), /OCR_ENDPOINT_MUST_USE_HTTPS/);
  });

  await withOcrEnv({
    DOCUMENT_OCR_ENABLED: "true",
    DOCUMENT_OCR_API_KEY: "test-key",
    DOCUMENT_OCR_BASE_URL: "https://workspace.example.com/v1",
  }, async () => {
    await assert.rejects(
      requestQwenOcr("http://storage.example.com/file.pdf", async () => {
        throw new Error("fetch should not be called");
      }),
      /OCR_FILE_URL_MUST_USE_HTTPS/,
    );
  });
});

test("surfaces provider HTTP failures without exposing response bodies", async () => {
  await withOcrEnv({
    DOCUMENT_OCR_ENABLED: "true",
    DOCUMENT_OCR_API_KEY: "test-key",
    DOCUMENT_OCR_BASE_URL: "https://workspace.example.com/v1",
  }, async () => {
    await assert.rejects(
      requestQwenOcr("https://storage.example.com/file.pdf", async () => new Response("private provider detail", { status: 429 })),
      /OCR_PROVIDER_HTTP_429/,
    );
  });
});
