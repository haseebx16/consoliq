import ExcelJS from "exceljs";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { entities, groupAccounts, journalLines, journals, periods } from "@/db/schema";
import { periodLabel } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";

/** ERP-ready journal export (Excel). No auto-post — customer uploads into their system. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const current = await getCurrentUser();
  if (!current) return new Response("Unauthorized", { status: 401 });

  const { id } = await ctx.params;
  const [row] = await db
    .select({ journal: journals, period: periods })
    .from(journals)
    .innerJoin(periods, eq(periods.id, journals.periodId))
    .where(and(eq(journals.id, id), eq(journals.orgId, current.orgId)));
  if (!row) return new Response("Not found", { status: 404 });

  const lines = await db
    .select({
      code: groupAccounts.code,
      name: groupAccounts.name,
      entityCode: entities.code,
      debit: journalLines.debit,
      credit: journalLines.credit,
      memo: journalLines.memo,
    })
    .from(journalLines)
    .innerJoin(groupAccounts, eq(groupAccounts.id, journalLines.groupAccountId))
    .leftJoin(entities, eq(entities.id, journalLines.entityId))
    .where(eq(journalLines.journalId, id))
    .orderBy(asc(groupAccounts.code));

  const wb = new ExcelJS.Workbook();
  wb.creator = "ConsoliQ";
  const ws = wb.addWorksheet("Journal export");
  ws.columns = [
    { header: "DocumentDate", key: "date", width: 14 },
    { header: "Period", key: "period", width: 16 },
    { header: "JournalNumber", key: "number", width: 14 },
    { header: "Description", key: "description", width: 40 },
    { header: "AccountCode", key: "code", width: 14 },
    { header: "AccountName", key: "name", width: 36 },
    { header: "EntityCode", key: "entity", width: 12 },
    { header: "Debit", key: "debit", width: 14 },
    { header: "Credit", key: "credit", width: 14 },
    { header: "Memo", key: "memo", width: 28 },
    { header: "Status", key: "status", width: 12 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6E56" } };
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };

  const docDate = row.journal.reviewedAt ?? row.journal.createdAt;
  const number = `GJ-${String(row.journal.number).padStart(4, "0")}`;
  const label = periodLabel(row.period);

  for (const l of lines) {
    const r = ws.addRow({
      date: docDate.toISOString().slice(0, 10),
      period: label,
      number,
      description: row.journal.description,
      code: l.code,
      name: l.name,
      entity: l.entityCode ?? "",
      debit: Number(l.debit),
      credit: Number(l.credit),
      memo: l.memo ?? "",
      status: row.journal.status,
    });
    r.getCell("debit").numFmt = "#,##0.00";
    r.getCell("credit").numFmt = "#,##0.00";
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="consoliq-${number}-erp-export.xlsx"`,
    },
  });
}
