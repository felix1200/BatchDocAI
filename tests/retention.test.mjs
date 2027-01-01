import test from "node:test";
import assert from "node:assert/strict";
import { DOCUMENT_RETENTION_DAYS, getRetentionCutoffIso } from "../lib/retention.ts";

test("documents are retained for 30 days before cleanup", () => {
  assert.equal(DOCUMENT_RETENTION_DAYS, 30);
  assert.equal(
    getRetentionCutoffIso(new Date("2027-02-01T00:00:00.000Z")),
    "2027-01-02T00:00:00.000Z",
  );
});
