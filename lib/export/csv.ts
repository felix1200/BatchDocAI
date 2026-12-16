export type CsvValue = string | number | boolean | null | undefined;

function safeText(value: CsvValue) {
  const text = value === null || value === undefined ? "" : String(value);
  // Spreadsheet applications may evaluate cells beginning with formula markers.
  // Prefix an apostrophe when the first non-control/whitespace character is dangerous.
  return /^[\u0000-\u0020]*[=+\-@]/.test(text) ? "'" + text : text;
}

function csvCell(value: CsvValue) {
  const text = safeText(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function createCsv(headers: string[], rows: CsvValue[][]) {
  return "\uFEFF" + [headers, ...rows]
    .map(row => row.map(csvCell).join(","))
    .join("\r\n");
}
