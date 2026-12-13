import Decimal from "decimal.js";
import ExcelJS from "exceljs";
import { getCashFlowStatement, getLatestReport, getReconciliationMatrix } from "@/lib/reports";
import { periodLabel } from "@/lib/format";
import { getPeriod } from "@/lib/periods";
import { getCurrentUser } from "@/lib/session";

export async function GET(request: Request) {
  const current = await getCurrentUser();
  if (!current) return new Response("Unauthorized", { status: 401 });

  const periodId = new URL(request.url).searchParams.get("period");
  if (!periodId) return new Response("Missing period", { status: 400 });

  const period = await getPeriod(current.orgId, periodId);
  const [report, matrix, cashFlow] = await Promise.all([
    getLatestReport(current.orgId, periodId, current.presentationCurrency),
    getReconciliationMatrix(current.orgId, periodId, current.presentationCurrency),
    getCashFlowStatement(current.orgId, periodId, current.presentationCurrency),
  ]);
  if (!report) return new Response("No consolidation run for this period", { status: 404 });

  const wb = new ExcelJS.Workbook();
  wb.creator = "ConsoliQ";
  wb.created = new Date();

  const label = periodLabel(period);
  writeSheet(
    wb,
    "Balance sheet",
    `${current.orgName} — Consolidated statement of financial position`,
    label,
    current.presentationCurrency,
    report.accounts.filter((a) => a.type === "asset" || a.type === "liability" || a.type === "equity"),
    true,
  );
  writeSheet(
    wb,
    "Profit or loss",
    `${current.orgName} — Consolidated statement of profit or loss`,
    label,
    current.presentationCurrency,
    report.accounts.filter((a) => a.type === "revenue" || a.type === "expense"),
    false,
  );

  if (matrix) {
    const ws = wb.addWorksheet("Reconciliation");
    const entityCols = matrix.entities.filter((e) =>
      matrix.rows.some((r) => r.byEntity[e.id] && !r.byEntity[e.id]!.isZero()),
    );
    const headers = [
      "Code",
      "Caption",
      ...entityCols.map((e) => `${e.code} (${e.currency})`),
      "IC elim.",
      "NCI",
      "FX diff.",
      "Other adj.",
      "Consolidated",
    ];
    ws.addRow([`${current.orgName} — Consolidation reconciliation`]);
    ws.addRow([label]);
    ws.addRow([]);
    ws.addRow(headers);
    ws.getRow(1).font = { bold: true, size: 14 };
    ws.getRow(4).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6E56" } };

    for (const r of matrix.rows) {
      const disp = (v: Decimal) => {
        const d = r.type === "asset" || r.type === "expense" ? v : v.neg();
        return Number(d.toFixed(2));
      };
      const row = ws.addRow([
        r.code,
        r.name,
        ...entityCols.map((e) => disp(r.byEntity[e.id] ?? new Decimal(0))),
        disp(r.intercompany),
        disp(r.nci),
        disp(r.fxDifference),
        disp(r.otherAdjustments),
        disp(r.consolidated),
      ]);
      for (let c = 3; c <= headers.length; c++) row.getCell(c).numFmt = "#,##0.00;(#,##0.00)";
    }
  }

  if (cashFlow) {
    const ws = wb.addWorksheet("Cash flow");
    ws.addRow([`${current.orgName} — Consolidated cash flow (indirect)`]);
    ws.addRow([label]);
    ws.addRow([]);
    ws.addRow(["Line", current.presentationCurrency]);
    ws.getRow(1).font = { bold: true, size: 14 };
    ws.getRow(4).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6E56" } };
    for (const l of cashFlow.lines) {
      const row = ws.addRow([l.label, Number(l.amount.toFixed(2))]);
      row.getCell(2).numFmt = "#,##0.00;(#,##0.00)";
      if (l.section === "summary") row.font = { bold: true };
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const filename = `consoliq-reports-${period.year}-${String(period.month).padStart(2, "0")}${
    (period.specialPeriod ?? 0) > 0 ? `-sp${period.specialPeriod}` : ""
  }.xlsx`;
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

function writeSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  title: string,
  period: string,
  currency: string,
  accounts: { code: string; name: string; type: string; category: string | null; amount: Decimal }[],
  isBs: boolean,
) {
  const ws = wb.addWorksheet(sheetName);
  ws.columns = [
    { header: "Code", key: "code", width: 12 },
    { header: "Caption", key: "name", width: 48 },
    { header: "Category", key: "category", width: 28 },
    { header: currency, key: "amount", width: 18 },
  ];

  ws.spliceRows(1, 0, [title], [period], []);
  ws.getRow(1).font = { bold: true, size: 14 };
  ws.getRow(2).font = { italic: true, color: { argb: "FF666666" } };
  ws.getRow(4).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6E56" } };

  const order = isBs
    ? (["asset", "liability", "equity"] as const)
    : (["revenue", "expense"] as const);

  for (const type of order) {
    const rows = accounts.filter((a) => a.type === type);
    if (!rows.length) continue;
    const header = ws.addRow([type.toUpperCase(), "", "", ""]);
    header.font = { bold: true };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F2EE" } };

    let sub = new Decimal(0);
    for (const r of rows) {
      const display = r.type === "asset" || r.type === "expense" ? r.amount : r.amount.neg();
      sub = sub.plus(display);
      const row = ws.addRow([r.code, r.name, r.category ?? "", Number(display.toFixed(2))]);
      row.getCell(4).numFmt = "#,##0.00;(#,##0.00)";
    }
    const total = ws.addRow(["", `Total ${type}`, "", Number(sub.toFixed(2))]);
    total.font = { bold: true };
    total.getCell(4).numFmt = "#,##0.00;(#,##0.00)";
    ws.addRow([]);
  }

  if (isBs) {
    const assets = accounts.filter((a) => a.type === "asset").reduce((s, a) => s.plus(a.amount), new Decimal(0));
    const le = accounts
      .filter((a) => a.type === "liability" || a.type === "equity")
      .reduce((s, a) => s.plus(a.amount.neg()), new Decimal(0));
    const r1 = ws.addRow(["", "Total assets", "", Number(assets.toFixed(2))]);
    const r2 = ws.addRow(["", "Total liabilities and equity", "", Number(le.toFixed(2))]);
    r1.font = r2.font = { bold: true, size: 12 };
    r1.getCell(4).numFmt = r2.getCell(4).numFmt = "#,##0.00;(#,##0.00)";
  } else {
    const revenue = accounts.filter((a) => a.type === "revenue").reduce((s, a) => s.plus(a.amount.neg()), new Decimal(0));
    const expense = accounts.filter((a) => a.type === "expense").reduce((s, a) => s.plus(a.amount), new Decimal(0));
    const r = ws.addRow(["", "Profit / (loss) for the period", "", Number(revenue.minus(expense).toFixed(2))]);
    r.font = { bold: true, size: 12 };
    r.getCell(4).numFmt = "#,##0.00;(#,##0.00)";
  }
}
