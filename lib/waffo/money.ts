const USD_AMOUNT = /^\\$?(?:(?:0|[1-9]\\d{0,2}(?:,\\d{3})+)|(?:0|[1-9]\\d*))(?:\\.(\\d{1,2}))?$/;

export function parseUsdAmountToMinor(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  const match = USD_AMOUNT.exec(normalized);
  if (!match) return null;

  const unsigned = normalized.replace(/^\\$/, "").replaceAll(",", "");
  const [whole, fraction = ""] = unsigned.split(".");
  try {
    const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
    if (minor <= 0n || minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return Number(minor);
  } catch {
    return null;
  }
}
