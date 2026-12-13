import "server-only";

import { db, type Tx } from "@/db";
import { fxRates } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { periodLabel } from "@/lib/format";
import { FX_PROVIDER, type AutoFxRow } from "@/lib/fx-rates";
import type { CurrentUser } from "@/lib/session";

type Actor = Pick<CurrentUser, "id" | "email" | "role" | "orgId">;
type Period = { id: string; year: number; month: number; specialPeriod?: number | null };

export async function persistFxRates(opts: {
  actor: Actor;
  period: Period;
  rows: AutoFxRow[];
  source: "manual" | "auto";
  provider?: string | null;
}) {
  const { actor, period, rows, source } = opts;
  const provider = source === "auto" ? (opts.provider ?? FX_PROVIDER) : null;
  const fetchedAt = source === "auto" ? new Date() : null;

  await db.transaction(async (tx: Tx) => {
    for (const r of rows) {
      await tx
        .insert(fxRates)
        .values({
          orgId: actor.orgId,
          periodId: period.id,
          currency: r.currency,
          closing: r.closing,
          average: r.average,
          historical: r.historical,
          source,
          provider,
          fetchedAt,
        })
        .onConflictDoUpdate({
          target: [fxRates.periodId, fxRates.currency],
          set: {
            closing: r.closing,
            average: r.average,
            historical: r.historical,
            source,
            provider,
            fetchedAt,
          },
        });
    }
    await writeAudit(
      actor,
      {
        action: source === "auto" ? "fx.auto_filled" : "fx.saved",
        targetType: "period",
        targetId: period.id,
        details: { period: periodLabel(period), source, provider, rates: rows },
      },
      tx,
    );
  });
}
