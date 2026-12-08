/**
 * Seeds a minimal close cycle for E2E testing under the first organization.
 */
import { createRequire } from "module";
import { config } from "dotenv";
config({ path: ".env.local" });

// Allow importing server-only modules from a CLI script.
const require = createRequire(import.meta.url);
require("module").Module.prototype.require = new Proxy(require("module").Module.prototype.require, {
  apply(target, thisArg, args: [string]) {
    if (args[0] === "server-only") return {};
    return Reflect.apply(target, thisArg, args);
  },
});

async function main() {
  const { and, desc, eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const schema = await import("../src/db/schema");
  const { DEFAULT_RATE_TYPE, IFRS_STARTER_CHART } = await import("../src/lib/coa-template");
  const { loadAndConsolidate } = await import("../src/lib/consolidation/load");

  const {
    entities,
    groupAccounts,
    periods,
    fxRates,
    entityAccounts,
    trialBalances,
    trialBalanceLines,
    organizations,
    user,
    journals,
    journalLines,
    consolidationRuns,
    consolidationLines,
  } = schema;

  const [org] = await db.select().from(organizations).limit(1);
  if (!org) throw new Error("No org");
  const [admin] = await db.select().from(user).where(eq(user.email, "e2e-admin@consoliq.test")).limit(1);
  if (!admin) throw new Error("E2E admin missing — run ensure-e2e-admin.ts first");

  async function ensurePeriod(year: number, month: number, specialPeriod: number) {
    const [existing] = await db
      .select()
      .from(periods)
      .where(
        and(
          eq(periods.orgId, org.id),
          eq(periods.year, year),
          eq(periods.month, month),
          eq(periods.specialPeriod, specialPeriod),
        ),
      );
    if (existing) return existing;
    const [created] = await db
      .insert(periods)
      .values({ orgId: org.id, year, month, specialPeriod, status: "open" })
      .returning();
    return created;
  }

  const period = await ensurePeriod(2026, 12, 0);
  const prior = await ensurePeriod(2026, 11, 0);
  await ensurePeriod(2026, 12, 1);

  async function upsertEntity(code: string, values: typeof entities.$inferInsert) {
    const [ex] = await db
      .select()
      .from(entities)
      .where(and(eq(entities.orgId, org.id), eq(entities.code, code)));
    if (ex) {
      const [updated] = await db
        .update(entities)
        .set({
          name: values.name,
          functionalCurrency: values.functionalCurrency,
          parentId: values.parentId ?? null,
          ownershipPct: values.ownershipPct,
          method: values.method,
          acquisitionEquity: values.acquisitionEquity ?? null,
          active: true,
        })
        .where(eq(entities.id, ex.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(entities).values(values).returning();
    return created;
  }

  const hold = await upsertEntity("HOLD", {
    orgId: org.id,
    code: "HOLD",
    name: "HoldCo Saudi",
    country: "SA",
    functionalCurrency: "SAR",
    ownershipPct: "100",
    method: "full",
    active: true,
  });
  const pkco = await upsertEntity("PKCO", {
    orgId: org.id,
    code: "PKCO",
    name: "Pakistan Co",
    country: "PK",
    functionalCurrency: "PKR",
    parentId: hold.id,
    ownershipPct: "80",
    method: "full",
    acquisitionEquity: "500000",
    active: true,
  });

  const existingGa = await db.select().from(groupAccounts).where(eq(groupAccounts.orgId, org.id));
  if (existingGa.length < 10) {
    const codes = new Set(existingGa.map((a) => a.code));
    const tags = new Set(existingGa.map((a) => a.systemTag).filter(Boolean));
    const toInsert = IFRS_STARTER_CHART.filter((a) => !codes.has(a.code)).map((a) => ({
      orgId: org.id,
      code: a.code,
      name: a.name,
      type: a.type,
      category: a.category,
      rateType: DEFAULT_RATE_TYPE[a.type],
      isIntercompany: a.isIntercompany ?? false,
      systemTag: a.systemTag && !tags.has(a.systemTag) ? a.systemTag : null,
      cashFlowClass: a.cashFlowClass ?? "none",
    }));
    if (toInsert.length) await db.insert(groupAccounts).values(toInsert);
  }
  const chart = await db.select().from(groupAccounts).where(eq(groupAccounts.orgId, org.id));
  const byCode = new Map(chart.map((a) => [a.code, a]));

  for (const p of [period, prior]) {
    await db
      .insert(fxRates)
      .values({
        orgId: org.id,
        periodId: p.id,
        currency: "PKR",
        closing: "0.013600",
        average: "0.013500",
        historical: "0.014000",
      })
      .onConflictDoUpdate({
        target: [fxRates.periodId, fxRates.currency],
        set: { closing: "0.013600", average: "0.013500", historical: "0.014000" },
      });
  }

  async function seedTb(
    entity: typeof hold,
    periodId: string,
    lines: { code: string; name: string; debit: string; credit: string }[],
  ) {
    for (const l of lines) {
      await db
        .insert(entityAccounts)
        .values({
          entityId: entity.id,
          code: l.code,
          name: l.name,
          groupAccountId: byCode.get(l.code)?.id ?? null,
          mappingSource: byCode.get(l.code) ? "manual" : null,
          mappedBy: admin.id,
          mappedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [entityAccounts.entityId, entityAccounts.code],
          set: {
            name: l.name,
            groupAccountId: byCode.get(l.code)?.id ?? null,
            mappingSource: byCode.get(l.code) ? "manual" : null,
          },
        });
    }
    const accounts = await db.select().from(entityAccounts).where(eq(entityAccounts.entityId, entity.id));
    const accByCode = new Map(accounts.map((a) => [a.code, a]));

    const [tb] = await db
      .insert(trialBalances)
      .values({
        entityId: entity.id,
        periodId,
        status: "approved",
        source: "upload",
        fileName: "e2e-seed.xlsx",
        uploadedBy: admin.id,
        submittedBy: admin.id,
        submittedAt: new Date(),
        reviewedBy: admin.id,
        reviewedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [trialBalances.entityId, trialBalances.periodId],
        set: {
          status: "approved",
          uploadedBy: admin.id,
          submittedBy: admin.id,
          reviewedBy: admin.id,
          reviewedAt: new Date(),
        },
      })
      .returning();

    await db.delete(trialBalanceLines).where(eq(trialBalanceLines.trialBalanceId, tb.id));
    await db.insert(trialBalanceLines).values(
      lines.map((l, i) => ({
        trialBalanceId: tb.id,
        entityAccountId: accByCode.get(l.code)!.id,
        debit: l.debit,
        credit: l.credit,
        sourceRow: i + 2,
      })),
    );
  }

  const holdLines = [
    { code: "1800", name: "Cash", debit: "5000000.00", credit: "0" },
    { code: "1300", name: "Investment in subsidiaries", debit: "400000.00", credit: "0" },
    { code: "1600", name: "Trade receivables", debit: "1000000.00", credit: "0" },
    { code: "2500", name: "Trade payables", debit: "0", credit: "800000.00" },
    { code: "3000", name: "Share capital", debit: "0", credit: "3000000.00" },
    { code: "3200", name: "Retained earnings", debit: "0", credit: "1600000.00" },
    { code: "4000", name: "Revenue", debit: "0", credit: "2000000.00" },
    { code: "6000", name: "Salaries", debit: "1000000.00", credit: "0" },
  ];
  const pkLines = [
    { code: "1800", name: "Cash", debit: "3000000.00", credit: "0" },
    { code: "1600", name: "Trade receivables", debit: "1500000.00", credit: "0" },
    { code: "1000", name: "PPE", debit: "2000000.00", credit: "0" },
    { code: "2500", name: "Trade payables", debit: "0", credit: "500000.00" },
    { code: "3000", name: "Share capital", debit: "0", credit: "2500000.00" },
    { code: "3200", name: "Retained earnings", debit: "0", credit: "1500000.00" },
    { code: "4000", name: "Revenue", debit: "0", credit: "2000000.00" },
    { code: "6000", name: "Salaries", debit: "1000000.00", credit: "0" },
  ];

  for (const p of [prior, period]) {
    await seedTb(hold, p.id, holdLines);
    await seedTb(pkco, p.id, pkLines);
  }

  for (const p of [prior, period]) {
    const loaded = await loadAndConsolidate(org.id, p.id, org.presentationCurrency);
    const result = loaded.result;
    if (result.errors.length) {
      console.error("Consolidation errors", p.month, result.errors);
      continue;
    }
    const [run] = await db
      .insert(consolidationRuns)
      .values({
        orgId: org.id,
        periodId: p.id,
        runBy: admin.id,
        preview: false,
        warnings: result.warnings,
        entityIds: result.includedEntityIds,
      })
      .returning();
    if (result.lines.length) {
      await db.insert(consolidationLines).values(
        result.lines.map((l) => ({
          runId: run.id,
          groupAccountId: l.accountId,
          entityId: l.entityId,
          stage: l.stage,
          localAmount: l.localAmount?.toFixed(2) ?? null,
          rate: l.rate?.toString() ?? null,
          amount: l.amount.toFixed(2),
          sourceType: l.sourceType,
          sourceId: l.sourceId,
          note: l.note,
        })),
      );
    }
    console.log("Consolidated", p.year, p.month, "lines", result.lines.length);
  }

  const [maxNum] = await db
    .select({ n: journals.number })
    .from(journals)
    .where(eq(journals.orgId, org.id))
    .orderBy(desc(journals.number))
    .limit(1);
  const number = (maxNum?.n ?? 0) + 1;
  const [journal] = await db
    .insert(journals)
    .values({
      orgId: org.id,
      periodId: period.id,
      number,
      description: "E2E accrual — group audit fee",
      status: "draft",
      createdBy: admin.id,
    })
    .returning();
  await db.insert(journalLines).values([
    {
      journalId: journal.id,
      groupAccountId: byCode.get("6200")!.id,
      debit: "50000.00",
      credit: "0",
      memo: "Audit fee",
    },
    {
      journalId: journal.id,
      groupAccountId: byCode.get("2600")!.id,
      debit: "0",
      credit: "50000.00",
      memo: "Accrual",
    },
  ]);

  console.log(
    JSON.stringify({
      org: org.name,
      periodId: period.id,
      hold: hold.code,
      pkco: pkco.code,
      journalId: journal.id,
      message: "Seed complete",
    }),
  );
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
