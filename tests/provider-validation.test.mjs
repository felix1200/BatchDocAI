import test from "node:test";
import assert from "node:assert/strict";
import { validateProviderOutputForInput } from "../lib/extraction/provider.ts";

const input = {
  fileName: "sample-invoice.pdf",
  documentType: "commercial_invoice",
  pages: [
    { pageNumber: 1, text: "Invoice Number: INV-123\nTotal Due: USD 500.00" },
    { pageNumber: 2, text: "Payment terms: Net 15" },
  ],
};

function output(overrides = {}) {
  return {
    documentType: "commercial_invoice",
    fields: [{
      key: "invoice_number",
      value: "INV-123",
      sourcePage: 1,
      evidence: "Invoice Number: INV-123",
      confidence: 0.91,
      reviewRequired: false,
    }],
    warnings: [],
    ...overrides,
  };
}

test("validates page evidence and forces human review", () => {
  const result = validateProviderOutputForInput(output(), input);
  assert.equal(result.fields[0].reviewRequired, true);
});

test("rejects a value with evidence not present in its source page", () => {
  assert.throws(() => validateProviderOutputForInput(output({
    fields: [{ ...output().fields[0], evidence: "Invoice Number: INV-999" }],
  }), input), /PROVIDER_EVIDENCE_NOT_IN_SOURCE/);
});

test("rejects evidence attached to a page not in the input", () => {
  assert.throws(() => validateProviderOutputForInput(output({
    fields: [{ ...output().fields[0], sourcePage: 9 }],
  }), input), /PROVIDER_EVIDENCE_PAGE_NOT_FOUND/);
});

test("rejects fields outside the requested document type allowlist", () => {
  assert.throws(() => validateProviderOutputForInput(output({
    fields: [{ ...output().fields[0], key: "bank_account_number" }],
  }), input), /PROVIDER_RETURNED_UNSUPPORTED_FIELD/);
});

test("rejects a provider changing the document type", () => {
  assert.throws(() => validateProviderOutputForInput(output({
    documentType: "business_contract",
  }), input), /PROVIDER_DOCUMENT_TYPE_MISMATCH/);
});

 
test("calls the configured OpenAI-compatible endpoint and validates its JSON response", async () => {
  const { OpenAICompatibleExtractionProvider } = await import("../lib/extraction/provider.ts");
  let requestedUrl = "";
  let requestedBody;
  const fakeFetch = async (url, init) => {
    requestedUrl = String(url);
    requestedBody = JSON.parse(init.body);
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(output()) } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const provider = new OpenAICompatibleExtractionProvider(
    "test-key", "test-model", "https://ai.example.test/v1", fakeFetch,
  );
  const result = await provider.extract(input);
  assert.equal(requestedUrl, "https://ai.example.test/v1/chat/completions");
  assert.equal(requestedBody.model, "test-model");
  assert.equal(requestedBody.response_format.type, "json_object");
  assert.equal(result.fields[0].reviewRequired, true);
});

test("normalizes fields returned as an object map", () => {
  const result = validateProviderOutputForInput({
    documentType: "commercial_invoice",
    fields: {
      invoice_number: {
        value: "INV-123",
        sourcePage: 1,
        evidence: "Invoice Number: INV-123",
        confidence: 0.9,
      },
    },
  }, input);
  assert.equal(result.fields.find(field => field.key === "invoice_number").value, "INV-123");
  assert.equal(result.fields.find(field => field.key === "invoice_number").reviewRequired, true);
});

test("normalizes a root array and permissive aliases", () => {
  const result = validateProviderOutputForInput([{
    key: "invoice_number",
    value: "INV-123",
    sourcePage: "1",
    evidence: "Invoice Number: INV-123",
    confidence: "0.8",
    reviewRequired: false,
    extra: "ignored",
  }], input);
  assert.equal(result.documentType, "commercial_invoice");
  assert.equal(result.fields.find(field => field.key === "invoice_number").value, "INV-123");
});

test("reports a clear code for invalid provider output shapes", () => {
  assert.throws(() => validateProviderOutputForInput({
    documentType: "commercial_invoice",
    fields: "not-an-array",
  }, input), /PROVIDER_INVALID_OUTPUT/);
});

test("requires HTTPS for remote provider endpoints", async () => {
  const { OpenAICompatibleExtractionProvider } = await import("../lib/extraction/provider.ts");
  assert.throws(
    () => new OpenAICompatibleExtractionProvider("key", "model", "http://ai.example.test/v1"),
    /DOCUMENT_AI_BASE_URL_MUST_USE_HTTPS/,
  );
});
