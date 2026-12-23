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

test("reads plain text from a Qwen VL OCR chat completion", () => {
  assert.equal(parseQwenOcrText({
    choices: [{ message: { content: " Invoice # 100 \nTotal: $120.00 " } }],
  }), "Invoice # 100 \nTotal: $120.00");
});

test("joins text parts from a multimodal chat completion", () => {
  assert.equal(parseQwenOcrText({
    choices: [{ message: { content: [
      { type: "text", text: "Invoice #100" },
      { type: "text", text: "Total: USD 75.00" },
    ] } }],
  }), "Invoice #100\nTotal: USD 75.00");
});

test("prefers Qwen 3.5 post-processed OCR text", () => {
  assert.equal(parseQwenOcrText({
    choices: [{ message: {
      content: "",
      ocr_result: { processed_text: "Invoice # BD-123\\nTotal: USD 135.00" },
    } }],
  }), "Invoice # BD-123\\nTotal: USD 135.00");
});

test("rejects a response without OCR text", () => {
  assert.throws(() => parseQwenOcrText({ choices: [] }), /OCR_INVALID_RESPONSE/);
});

test("builds the Virginia chat-completions endpoint and defaults to qwen3.5-ocr", async () => {
  await withOcrEnv({
    DOCUMENT_OCR_ENABLED: "true",
    DOCUMENT_OCR_API_KEY: "test-key",
    DOCUMENT_OCR_BASE_URL: "https://workspace.us-east-1.maas.aliyuncs.com/compatible-mode/v1/",
  }, () => {
    assert.deepEqual(getOcrConfiguration(), {
      apiKey: "test-key",
      endpoint: "https://workspace.us-east-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions",
      model: "qwen3.5-ocr",
    });
  });
});

test("sends a rendered page image to Qwen using OpenAI-compatible chat completions", async () => {
  await withOcrEnv({
    DOCUMENT_OCR_ENABLED: "true",
    DOCUMENT_OCR_API_KEY: "test-key",
    DOCUMENT_OCR_BASE_URL: "https://workspace.example.com/compatible-mode/v1",
    DOCUMENT_OCR_MODEL: "qwen-vl-ocr",
  }, async () => {
    let requestUrl;
    let requestOptions;
    const fetchMock = async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return new Response(JSON.stringify({
        choices: [{ message: { content: "Invoice 123\nTotal USD 75.00" } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };

    const text = await requestQwenOcr("https://storage.example.com/signed/one-page.png?token=temporary", fetchMock);
    assert.equal(text, "Invoice 123\nTotal USD 75.00");
    assert.equal(requestUrl, "https://workspace.example.com/compatible-mode/v1/chat/completions");
    assert.equal(requestOptions.method, "POST");
    assert.equal(requestOptions.headers.Authorization, "Bearer test-key");
    const body = JSON.parse(requestOptions.body);
    assert.equal(body.model, "qwen3.5-ocr");
    assert.equal(body.messages[0].content[0].image_url.url, "https://storage.example.com/signed/one-page.png?token=temporary");
    assert.equal(body.messages[0].content[0].min_pixels, 3072);
    assert.equal(body.messages[0].content[0].max_pixels, 8388608);
  });
});

test("rejects non-HTTPS OCR endpoints and image URLs", async () => {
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
      requestQwenOcr("http://storage.example.com/file.png", async () => {
        throw new Error("fetch should not be called");
      }),
      /OCR_IMAGE_URL_MUST_USE_HTTPS/,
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
      requestQwenOcr("https://storage.example.com/file.png", async () => new Response("private provider detail", { status: 429 })),
      /OCR_PROVIDER_HTTP_429/,
    );
  });
});
