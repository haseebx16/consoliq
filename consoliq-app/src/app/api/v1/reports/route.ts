import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { periods } from "@/db/schema";
import { jsonError, requireApiPrincipal } from "@/lib/api-auth";
import { periodLabel } from "@/lib/format";
import { getCashFlowStatement, getLatestReport, getReconciliationMatrix } from "@/lib/reports";

/**
 * GET /api/v1/reports?period=YYYY-MM|periodId&view=bs|pl|recon|cf
 * Auth: Bearer API token (scope reports.read) or signed-in session.
 */
export async function GET(request: Request) {
  const auth = await requireApiPrincipal(request, "reports.read");
  if (!auth.ok) return jsonError(auth.status, auth.error);

  const url = new URL(request.url);
  const periodParam = url.searchParams.get("period");
  const view = url.searchParams.get("view") ?? "recon";
  if (!periodParam) return jsonError(400, "Query period is required (UUID or YYYY-MM).");

  const period = await resolvePeriodParam(auth.principal.orgId, periodParam);
  if (!period) return jsonError(404, "Period not found.");

  const ccy = auth.principal.presentationCurrency;

  if (view === "recon") {
    const matrix = await getReconciliationMatrix(auth.principal.orgId, period.id, ccy);
    if (!matrix) return jsonError(404, "No consolidation run for this period.");
    return Response.json({
      org: auth.principal.orgName,
      period: { id: period.id, label: periodLabel(period), year: period.year, month: period.month, specialPeriod: period.specialPeriod },
      currency: ccy,
      runId: matrix.run.id,
      runAt: matrix.run.createdAt,
      entities: matrix.entities,
      rows: matrix.rows.map((r) => ({
        accountId: r.accountId,
        code: r.code,
        name: r.name,
        type: r.type,
        category: r.category,
        byEntity: Object.fromEntries(Object.entries(r.byEntity).map(([k, v]) => [k, v.toFixed(2)])),
        companyTotal: r.companyTotal.toFixed(2),
        intercompany: r.intercompany.toFixed(2),
        nci: r.nci.toFixed(2),
        fxDifference: r.fxDifference.toFixed(2),
        otherAdjustments: r.otherAdjustments.toFixed(2),
        consolidated: r.consolidated.toFixed(2),
      })),
    });
  }

  if (view === "cf") {
    const cf = await getCashFlowStatement(auth.principal.orgId, period.id, ccy);
    if (!cf) return jsonError(404, "No consolidation run for this period.");
    return Response.json({
      org: auth.principal.orgName,
      period: { id: period.id, label: periodLabel(period) },
      currency: ccy,
      runId: cf.run.id,
      lines: cf.lines.map((l) => ({ ...l, amount: l.amount.toFixed(2) })),
      openingCash: cf.openingCash.toFixed(2),
      closingCash: cf.closingCash.toFixed(2),
      netChange: cf.netChange.toFixed(2),
    });
  }

  const report = await getLatestReport(auth.principal.orgId, period.id, ccy);
  if (!report) return jsonError(404, "No consolidation run for this period.");
  const types =
    view === "pl" ? (["revenue", "expense"] as const) : (["asset", "liability", "equity"] as const);
  return Response.json({
    org: auth.principal.orgName,
    period: { id: period.id, label: periodLabel(period) },
    currency: ccy,
    view: view === "pl" ? "pl" : "bs",
    runId: report.run.id,
    accounts: report.accounts
      .filter((a) => (types as readonly string[]).includes(a.type))
      .map((a) => ({
        accountId: a.accountId,
        code: a.code,
        name: a.name,
        type: a.type,
        category: a.category,
        amount: a.amount.toFixed(2),
      })),
  });
}

async function resolvePeriodParam(orgId: string, param: string) {
  if (/^[0-9a-f-]{36}$/i.test(param)) {
    const [p] = await db
      .select()
      .from(periods)
      .where(and(eq(periods.id, param), eq(periods.orgId, orgId)));
    return p ?? null;
  }
  const m = param.match(/^(\d{4})-(\d{1,2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const [p] = await db
    .select()
    .from(periods)
    .where(
      and(eq(periods.orgId, orgId), eq(periods.year, year), eq(periods.month, month), eq(periods.specialPeriod, 0)),
    );
  return p ?? null;
}
