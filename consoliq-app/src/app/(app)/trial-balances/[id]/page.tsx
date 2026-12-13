import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { entities, periods, trialBalances } from "@/db/schema";
import { canAccessEntity, requirePage } from "@/lib/session";

export default async function TrialBalancePage({ params }: { params: Promise<{ id: string }> }) {
  const current = await requirePage("reports.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [row] = await db
    .select({
      entityId: trialBalances.entityId,
      periodId: trialBalances.periodId,
    })
    .from(trialBalances)
    .innerJoin(entities, eq(entities.id, trialBalances.entityId))
    .innerJoin(periods, eq(periods.id, trialBalances.periodId))
    .where(and(eq(trialBalances.id, id), eq(entities.orgId, current.orgId)))
    .limit(1);

  if (!row || !canAccessEntity(current, row.entityId)) notFound();
  redirect(`/trial-balances?period=${row.periodId}&entity=${row.entityId}`);
}