export const DOCUMENT_RETENTION_DAYS = 30;
export const DOCUMENT_RETENTION_MS = DOCUMENT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function getRetentionCutoffIso(now: Date = new Date()): string {
  return new Date(now.getTime() - DOCUMENT_RETENTION_MS).toISOString();
}
