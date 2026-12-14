import "server-only";

import { cache } from "react";
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  consolidationRuns,
  entities,
  entityAccounts,
  fxRates,
  groupAccounts,
  periods,
  trialBalanceLines,
  trialBalances,
} from "@/db/schema";

export type OnboardingStepId =
  | "entities"
  | "accounts"
  | "pipeline"
  | "mapping"
  | "review"
  | "fx"
  | "consolidate";

export type OnboardingStep = {
  id: OnboardingStepId;
  title: string;
  description: string;
  href: string;
  done: boolean;
  optional?: boolean;
};

export type OnboardingState = {
  entityCount: number;
  mode: "full" | "corner" | "done";
  steps: OnboardingStep[];
  doneCount: number;
  totalCount: number;
  next: OnboardingStep | null;
};

export const getOnboardingState = cache(async function getOnboardingState(
  orgId: string,
  presentationCurrency: string,
): Promise<OnboardingState> {
  const [entityRows, [accountCount], periodRows, tbRows, [runCount]] = await Promise.all([
    db
      .select({ id: entities.id, currency: entities.functionalCurrency })
      .from(entities)
      .where(and(eq(entities.orgId, orgId), eq(entities.active, true))),
    db.select({ n: count() }).from(groupAccounts).where(eq(groupAccounts.orgId, orgId)),
    db
      .select({ id: periods.id, status: periods.status })
      .from(periods)
      .where(eq(periods.orgId, orgId)),
    db
      .select({ status: trialBalances.status })
      .from(trialBalances)
      .innerJoin(entities, eq(entities.id, trialBalances.entityId))
      .where(eq(entities.orgId, orgId)),
    db.select({ n: count() }).from(consolidationRuns).where(eq(consolidationRuns.orgId, orgId)),
  ]);

  const entityCount = entityRows.length;
  const tbCount = tbRows.length;
  const approvedTbCount = tbRows.filter((t) => t.status === "approved").length;
  const openPeriod = periodRows.find((p) => p.status === "open") ?? periodRows[0] ?? null;
  const foreignCurrencies = [...new Set(entityRows.map((e) => e.currency).filter((c) => c !== presentationCurrency))];

  let unmapped = 0;
  let fxMissing = 0;

  if (openPeriod && tbCount > 0) {
    const [u] = await db
      .select({
        n: sql<number>`count(distinct ${entityAccounts.id})`.mapWith(Number),
      })
      .from(entityAccounts)
      .innerJoin(trialBalanceLines, eq(trialBalanceLines.entityAccountId, entityAccounts.id))
      .innerJoin(trialBalances, eq(trialBalances.id, trialBalanceLines.trialBalanceId))
      .innerJoin(entities, eq(entities.id, trialBalances.entityId))
      .where(
        and(
          eq(entities.orgId, orgId),
          eq(trialBalances.periodId, openPeriod.id),
          isNull(entityAccounts.groupAccountId),
        ),
      );
    unmapped = u?.n ?? 0;
  }

  if (openPeriod && foreignCurrencies.length) {
    const rates = await db
      .select({ currency: fxRates.currency })
      .from(fxRates)
      .where(eq(fxRates.periodId, openPeriod.id));
    const have = new Set(rates.map((r) => r.currency));
    fxMissing = foreignCurrencies.filter((c) => !have.has(c)).length;
  }

  const periodQuery = openPeriod ? `?period=${openPeriod.id}` : "";

  const steps: OnboardingStep[] = [
    {
      id: "entities",
      title: "Add entities",
      description: "Create the parent and subsidiaries in your group structure.",
      href: "/entities",
      done: entityCount > 0,
    },
    {
      id: "accounts",
      title: "Set up group accounts",
      description: "Load the IFRS starter chart or add your own group chart of accounts.",
      href: "/accounts?view=group",
      done: accountCount.n > 0,
    },
    {
      id: "pipeline",
      title: "Import trial balances",
      description: "Upload each entity’s TB from the Data pipeline — local accounts auto-map where possible.",
      href: `/data-pipeline${periodQuery}`,
      done: tbCount > 0,
    },
    {
      id: "mapping",
      title: "Finish account mapping",
      description: "Fix any local accounts that did not auto-map to the group chart.",
      href: `/accounts${periodQuery}`,
      done: tbCount > 0 && unmapped === 0,
      optional: tbCount === 0,
    },
    {
      id: "review",
      title: "Review & approve trial balances",
      description: "Submit and approve each entity’s TB so consolidation can use final figures.",
      href: "/review",
      done: tbCount > 0 && approvedTbCount > 0 && approvedTbCount === tbCount,
      optional: tbCount === 0,
    },
    {
      id: "fx",
      title: "Enter FX rates",
      description: "Auto-fill or enter rates for foreign-currency entities.",
      href: `/fx${periodQuery}`,
      done: foreignCurrencies.length === 0 || fxMissing === 0,
      optional: foreignCurrencies.length === 0,
    },
    {
      id: "consolidate",
      title: "Run consolidation",
      description: "Produce the consolidation worksheet and financial statements.",
      href: `/consolidation${periodQuery}`,
      done: runCount.n > 0,
    },
  ];

  const required = steps.filter((s) => !s.optional);
  const doneCount = required.filter((s) => s.done).length;
  const totalCount = required.length;
  const next = steps.find((s) => !s.done && !s.optional) ?? steps.find((s) => !s.done) ?? null;

  let mode: OnboardingState["mode"] = "corner";
  if (entityCount === 0) mode = "full";
  else if (doneCount === totalCount) mode = "done";

  return { entityCount, mode, steps, doneCount, totalCount, next };
});
