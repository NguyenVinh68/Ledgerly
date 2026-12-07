/**
 * CSV an toàn cho Excel:
 *  - Chống "CSV injection": ô văn bản bắt đầu bằng = + - @ (hoặc tab/CR) sẽ bị Excel hiểu là công thức,
 *    nên được thêm dấu ' phía trước. Số thật (number) thì không đụng tới.
 *  - Thêm BOM UTF-8 để Excel đọc đúng tiếng Việt.
 */
export const CSV_BOM = "﻿";

export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], body: (string | number | null | undefined)[][]): string {
  const lines = [header.map(csvCell).join(",")];
  for (const row of body) lines.push(row.map(csvCell).join(","));
  return `${CSV_BOM}${lines.join("\r\n")}\r\n`;
}
