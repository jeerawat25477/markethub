/**
 * Small RFC 4180 CSV reader/writer for seller imports and error reports (no dependency).
 * Handles quoted fields with commas, doubled quotes and line breaks, CRLF/LF, and a UTF-8 BOM.
 */
export function parseCsv(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;
  while (i < input.length) {
    const c = input[i]!;
    if (quoted) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else field += c;
      i += 1;
      continue;
    }
    if (c === '"' && field === "") quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (c === "\r" && input[i + 1] === "\n") i += 1;
    } else field += c;
    i += 1;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  // Blank lines (a single empty field) carry no data
  return rows.filter((r) => !(r.length === 1 && r[0]!.trim() === ""));
}

const needsQuotes = /[",\r\n]|^\s|\s$/;
/** One CSV line per row; fields quoted only when needed. Starts with a BOM so Excel reads UTF-8. */
export function toCsv(rows: (string | number)[][]): string {
  const body = rows
    .map((r) =>
      r
        .map((v) => {
          const s = String(v);
          // Neutralise spreadsheet formulas (CSV injection)
          const safe = /^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
          return needsQuotes.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
        })
        .join(","),
    )
    .join("\r\n");
  return `﻿${body}\r\n`;
}

/** "1,299.5" / "1299.50" / "1299" baht → satang, without floats. Null when not a valid amount. */
export function bahtToSatang(input: string): number | null {
  const s = input.trim().replace(/,/g, "").replace(/^฿/, "");
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}
