import "server-only";

import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  entities,
  entityAccounts,
  fxRates,
  periods,
  trialBalanceLines,
  trialBalances,
  journals,
} from "@/db/schema";
import { can } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

export type NavBadges = Record<string, number>;

/** Counts for sidebar dots: pending reviews, unmapped accounts, missing FX, unloaded TBs. */
export async function getNavBadges(current: CurrentUser): Promise<NavBadges> {
  const orgId = current.orgId;
  const badges: NavBadges = {};

  const [openPeriod] = await db
    .select({ id: periods.id })
    .from(periods)
    .where(and(eq(periods.orgId, orgId), eq(periods.status, "open")))
    .orderBy(desc(periods.year), desc(periods.month))
    .limit(1);

  if (can(current.role, "tb.review") || can(current.role, "journal.review")) {
    let pending = 0;
    if (can(current.role, "tb.review")) {
      const [row] = await db
        .select({ n: count() })
        .from(trialBalances)
        .innerJoin(entities, eq(entities.id, trialBalances.entityId))
        .where(and(eq(entities.orgId, orgId), eq(trialBalances.status, "submitted")));
      pending += row?.n ?? 0;
    }
    if (can(current.role, "journal.review")) {
      const [row] = await db
        .select({ n: count() })
        .from(journals)
        .where(and(eq(journals.orgId, orgId), eq(journals.status, "submitted")));
      pending += row?.n ?? 0;
    }
    if (pending > 0) badges["/review"] = pending;
  }

  if (openPeriod && can(current.role, "reports.view")) {
    const entityRows = await db
      .select({ id: entities.id, currency: entities.functionalCurrency })
      .from(entities)
      .where(and(eq(entities.orgId, orgId), eq(entities.active, true)));

    if (entityRows.length && can(current.role, "tb.upload")) {
      const tbs = await db
        .select({ entityId: trialBalances.entityId })
        .from(trialBalances)
        .where(
          and(
            eq(trialBalances.periodId, openPeriod.id),
            inArray(
              trialBalances.entityId,
              entityRows.map((e) => e.id),
            ),
          ),
        );
      const loaded = new Set(tbs.map((t) => t.entityId));
      const missing = entityRows.filter((e) => !loaded.has(e.id)).length;
      if (missing > 0) badges["/data-pipeline"] = missing;
    }

    const [unmapped] = await db
      .select({ n: sql<number>`count(distinct ${entityAccounts.id})`.mapWith(Number) })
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
    if ((unmapped?.n ?? 0) > 0) badges["/accounts"] = unmapped!.n;

    const foreign = [...new Set(entityRows.map((e) => e.currency).filter((c) => c !== current.presentationCurrency))];
    if (foreign.length) {
      const rates = await db
        .select({ currency: fxRates.currency })
        .from(fxRates)
        .where(eq(fxRates.periodId, openPeriod.id));
      const have = new Set(rates.map((r) => r.currency));
      const missingFx = foreign.filter((c) => !have.has(c)).length;
      if (missingFx > 0) badges["/fx"] = missingFx;
    }
  }

  return badges;
}
