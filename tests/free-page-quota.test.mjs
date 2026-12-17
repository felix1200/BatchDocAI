import test from "node:test";
import assert from "node:assert/strict";
import {
  FREE_AI_PAGES_PER_ACCOUNT,
  getFreePagesRemaining,
  estimateFreeAndPaidPages,
  calculateSettledPageCharges,
} from "../lib/free-page-quota.ts";

test("each account starts with two free AI pages", () => {
  assert.equal(FREE_AI_PAGES_PER_ACCOUNT, 2);
  assert.equal(getFreePagesRemaining(0), 2);
});

test("free page usage is deducted from the lifetime allowance", () => {
  assert.equal(getFreePagesRemaining(1), 1);
  assert.equal(getFreePagesRemaining(2), 0);
  assert.equal(getFreePagesRemaining(9), 0);
});

test("batch estimate applies remaining free pages before paid credits", () => {
  assert.deepEqual(estimateFreeAndPaidPages(5, 2), { freePages: 2, paidPages: 3 });
  assert.deepEqual(estimateFreeAndPaidPages(1, 2), { freePages: 1, paidPages: 0 });
  assert.deepEqual(estimateFreeAndPaidPages(4, 0), { freePages: 0, paidPages: 4 });
});

test("failed pages do not consume free allowance or paid credits", () => {
  assert.deepEqual(calculateSettledPageCharges(1, 2, 3), {
    freePagesCharged: 1,
    paidCreditsCharged: 0,
    paidCreditsRefunded: 3,
    freePagesRefunded: 1,
  });
});

test("successful pages consume free pages first and then credits", () => {
  assert.deepEqual(calculateSettledPageCharges(4, 2, 3), {
    freePagesCharged: 2,
    paidCreditsCharged: 2,
    paidCreditsRefunded: 1,
    freePagesRefunded: 0,
  });
});
