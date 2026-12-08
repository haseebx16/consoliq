import "server-only";
import ExcelJS from "exceljs";
import { UserError } from "@/lib/action";

export type Sheet = { headers: string[]; rows: string[][] };

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 20_000;

/** Reads the first worksheet of an .xlsx or .csv file into header + string rows. */
export async function parseSpreadsheet(file: File): Promise<Sheet> {
  if (!file || file.size === 0) throw new UserError("Choose a file to upload.");
  if (file.size > MAX_BYTES) throw new UserError("File is larger than 10 MB.");

  const name = file.name.toLowerCase();
  let table: string[][];
  if (name.endsWith(".csv")) {
    table = parseCsv(await file.text());
  } else if (name.endsWith(".xlsx")) {
    table = await parseXlsx(await file.arrayBuffer());
  } else {
    throw new UserError("Upload an .xlsx or .csv file.");
  }

  const nonEmpty = table.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length < 2) throw new UserError("The file needs a header row and at least one data row.");
  if (nonEmpty.length > MAX_ROWS) throw new UserError(`The file has more than ${MAX_ROWS} rows.`);

  const [headerRow, ...rows] = nonEmpty;
  const width = Math.max(...nonEmpty.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => headerRow[i]?.trim() || `Column ${i + 1}`);
  return { headers, rows: rows.map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").trim())) };
}

async function parseXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw new UserError("Could not read the Excel file. Save it as .xlsx and try again.");
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new UserError("The Excel file has no worksheets.");

  const out: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      values[col - 1] = cellToString(cell.value);
    });
    out.push(Array.from(values, (v) => v ?? ""));
  });
  return out;
}

function cellToString(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return cellToString(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v) return String(v.text);
    if ("error" in v) return "";
  }
  return String(v);
}

/** RFC 4180 CSV parser that also accepts semicolon-delimited files. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
