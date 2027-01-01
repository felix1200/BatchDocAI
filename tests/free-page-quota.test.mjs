import test from "node:test";
import assert from "node:assert/strict";
import {
  FREE_AI_PAGES_PER_ACCOUNT,
  FREE_AI_PAGES_PER_DAY,
  getStartOfUtcDayIso,
  getFreePagesRemaining,
  estimateFreeAndPaidPages,
  calculateSettledPageCharges,
} from "../lib/free-page-quota.ts";

test("each account gets ten free AI pages per UTC day", () => {
  assert.equal(FREE_AI_PAGES_PER_DAY, 10);
  assert.equal(FREE_AI_PAGES_PER_ACCOUNT, 10);
  assert.equal(getFreePagesRemaining(0), 10);
  assert.equal(getStartOfUtcDayIso(new Date("2027-01-02T23:59:59.000Z")), "2027-01-02T00:00:00.000Z");
});

test("free page usage is deducted from today's allowance", () => {
  assert.equal(getFreePagesRemaining(1), 9);
  assert.equal(getFreePagesRemaining(9), 1);
  assert.equal(getFreePagesRemaining(10), 0);
  assert.equal(getFreePagesRemaining(19), 0);
});

test("batch estimate applies remaining free pages before paid credits", () => {
  assert.deepEqual(estimateFreeAndPaidPages(15, 10), { freePages: 10, paidPages: 5 });
  assert.deepEqual(estimateFreeAndPaidPages(1, 10), { freePages: 1, paidPages: 0 });
  assert.deepEqual(estimateFreeAndPaidPages(4, 0), { freePages: 0, paidPages: 4 });
});

test("failed pages do not consume free allowance or paid credits", () => {
  assert.deepEqual(calculateSettledPageCharges(1, 10, 0), {
    freePagesCharged: 1,
    paidCreditsCharged: 0,
    paidCreditsRefunded: 0,
    freePagesRefunded: 9,
  });
});

test("successful pages consume free pages first and then credits", () => {
  assert.deepEqual(calculateSettledPageCharges(12, 10, 5), {
    freePagesCharged: 10,
    paidCreditsCharged: 2,
    paidCreditsRefunded: 3,
    freePagesRefunded: 0,
  });
});
