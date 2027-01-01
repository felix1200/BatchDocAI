export const FREE_AI_PAGES_PER_DAY = 10;
// Backwards-compatible alias; the free allowance now resets every UTC day.
export const FREE_AI_PAGES_PER_ACCOUNT = FREE_AI_PAGES_PER_DAY;

export function getStartOfUtcDayIso(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

export function getFreePagesRemaining(netReservedPages: number): number {
  const used = Number.isFinite(netReservedPages) ? Math.max(0, netReservedPages) : 0;
  return Math.max(0, FREE_AI_PAGES_PER_DAY - used);
}

export function estimateFreeAndPaidPages(totalPages: number, freePagesAvailable: number) {
  const total = Number.isFinite(totalPages) ? Math.max(0, Math.floor(totalPages)) : 0;
  const available = Number.isFinite(freePagesAvailable) ? Math.max(0, Math.floor(freePagesAvailable)) : 0;
  const freePages = Math.min(total, available);
  return { freePages, paidPages: Math.max(0, total - freePages) };
}

export function calculateSettledPageCharges(completedPages: number, freePagesReserved: number, paidPagesReserved: number) {
  const completed = Number.isFinite(completedPages) ? Math.max(0, Math.floor(completedPages)) : 0;
  const freeReserved = Number.isFinite(freePagesReserved) ? Math.max(0, Math.floor(freePagesReserved)) : 0;
  const paidReserved = Number.isFinite(paidPagesReserved) ? Math.max(0, Math.floor(paidPagesReserved)) : 0;
  const freePagesCharged = Math.min(completed, freeReserved);
  const paidCreditsCharged = Math.min(paidReserved, Math.max(0, completed - freePagesCharged));
  return {
    freePagesCharged,
    paidCreditsCharged,
    paidCreditsRefunded: Math.max(0, paidReserved - paidCreditsCharged),
    freePagesRefunded: Math.max(0, freeReserved - freePagesCharged),
  };
}
