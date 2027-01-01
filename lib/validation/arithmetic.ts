export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/[^\d.,+-]/g, "");
  if (!text) return null;
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1);
  }
  text = text.replace(/^\+/, "");
  const hasDot = text.includes(".");
  const hasComma = text.includes(",");
  if (hasDot && hasComma) {
    const lastDot = text.lastIndexOf(".");
    const lastComma = text.lastIndexOf(",");
    if (lastComma > lastDot) {
      text = text.replace(/\./g, "").replace(/,/g, ".");
    } else {
      text = text.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = text.split(",");
    if (parts.length > 2 || /^\d{3}$/.test(parts[1] || "")) {
      text = parts.join("");
    } else {
      text = parts.join(".");
    }
  } else if (hasDot) {
    const parts = text.split(".");
    if (parts.length > 2) {
      const last = parts.pop()!;
      text = `${parts.join("")}.${last}`;
    }
  }
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function formatAmount(value: number) {
  return value.toFixed(2);
}

export type InvoiceArithmeticInput = {
  lineAmounts: unknown[];
  subtotal: unknown;
  tax: unknown;
  total: unknown;
  tolerance?: number;
};

/**
 * Advisory checks only. Returned messages are shown to the reviewer and never
 * modify extracted values.
 */
export function validateInvoiceArithmetic(input: InvoiceArithmeticInput): string[] {
  const warnings: string[] = [];
  const tolerance = input.tolerance ?? 0.02;
  const subtitle = parseAmount(input.subtotal);
  const tax = parseAmount(input.tax);
  const total = parseAmount(input.total);

  if (input.lineAmounts.length > 0) {
    const parsedLines = input.lineAmounts.map(parseAmount);
    const allLinesParsed = parsedLines.every(value => value !== null);
    if (allLinesParsed && subtitle !== null) {
      const lineSum = roundMoney(parsedLines.reduce<number>((sum, value) => sum + (value ?? 0), 0));
      if (Math.abs(lineSum - subtitle) > tolerance) {
        warnings.push(`Line items total ${formatAmount(lineSum)}, but the subtotal says ${formatAmount(subtitle)}.`);
      }
    }
  }

  if (subtitle !== null && tax !== null && total !== null) {
    const expected = roundMoney(subtitle + tax);
    if (Math.abs(expected - total) > tolerance) {
      warnings.push(`Subtotal ${formatAmount(subtitle)} + tax ${formatAmount(tax)} = ${formatAmount(expected)}, but the total says ${formatAmount(total)}.`);
    }
  }

  return warnings;
}
