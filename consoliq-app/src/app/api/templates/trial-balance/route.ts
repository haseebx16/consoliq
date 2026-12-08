import ExcelJS from "exceljs";
import { getCurrentUser } from "@/lib/session";

export async function GET() {
  if (!(await getCurrentUser())) return new Response("Unauthorized", { status: 401 });

  const wb = new ExcelJS.Workbook();
  wb.creator = "ConsoliQ";
  const ws = wb.addWorksheet("Trial balance");
  ws.columns = [
    { header: "Account code", key: "code", width: 16 },
    { header: "Account name", key: "name", width: 42 },
    { header: "Debit", key: "debit", width: 18, style: { numFmt: "#,##0.00" } },
    { header: "Credit", key: "credit", width: 18, style: { numFmt: "#,##0.00" } },
    { header: "Partner entity code", key: "partner", width: 22 },
  ];
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6E56" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];

  const notes = wb.addWorksheet("Instructions");
  notes.getColumn(1).width = 100;
  [
    "One row per account with its closing balance in the entity's functional currency.",
    "Use either Debit and Credit columns, or a single net balance column (debit positive, credit negative).",
    "Fill Partner entity code for intercompany balances, using the partner's entity code in ConsoliQ.",
    "Split an account across several rows if it has balances with more than one partner.",
    "Debits must equal credits.",
  ].forEach((t) => notes.addRow([t]));

  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="consoliq-trial-balance-template.xlsx"',
    },
  });
}
