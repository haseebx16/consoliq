import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { periods } from "@/db/schema";
import { UserError } from "@/lib/action";

export async function getPeriod(orgId: string, periodId: string) {
  const [period] = await db
    .select()
    .from(periods)
    .where(and(eq(periods.id, periodId), eq(periods.orgId, orgId)));
  if (!period) throw new UserError("Period not found.");
  return period;
}

/** All periods (newest first) plus the one selected by ?period=, defaulting to the latest open period. */
export async function resolvePeriod(orgId: string, requested?: string | string[]) {
  const all = await db
    .select()
    .from(periods)
    .where(eq(periods.orgId, orgId))
    .orderBy(desc(periods.year), desc(periods.month), desc(periods.specialPeriod));
  const id = typeof requested === "string" ? requested : undefined;
  // Prefer the normal month (SP0) over special/adjustment periods when no ?period= is set.
  const selected =
    all.find((p) => p.id === id) ??
    all.find((p) => p.status === "open" && (p.specialPeriod ?? 0) === 0) ??
    all.find((p) => p.status === "open") ??
    all[0] ??
    null;
  return { periods: all, selected };
}

export async function assertPeriodOpen(orgId: string, periodId: string) {
  const period = await getPeriod(orgId, periodId);
  if (period.status === "locked") throw new UserError("This period is locked. No changes are allowed.");
  return period;
}
