import { and, eq } from "drizzle-orm";
import { Coins } from "lucide-react";
import { db } from "@/db";
import { entities, fxRates } from "@/db/schema";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card } from "@/components/ui/card";
import { periodLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";
import { FxForm } from "./fx-form";

export default async function FxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { t } = await getT();
  const { period: requested } = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);

  const header = (
    <PageHeader
      eyebrow={t("pages.closeEyebrow")}
      title={t("pages.fxTitle")}
      description={t("pages.fxDesc", { ccy: current.presentationCurrency })}
      actions={
        selected && (
          <PeriodPicker
            periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
            selectedId={selected.id}
          />
        )
      }
    />
  );
  if (!selected) return (<>{header}<NoPeriod /></>);

  const [entityRows, rates] = await Promise.all([
    db
      .select({ code: entities.code, currency: entities.functionalCurrency })
      .from(entities)
      .where(and(eq(entities.orgId, current.orgId), eq(entities.active, true))),
    db.select().from(fxRates).where(eq(fxRates.periodId, selected.id)),
  ]);

  const currencies = [...new Set(entityRows.map((e) => e.currency))]
    .filter((c) => c !== current.presentationCurrency)
    .sort();
  const rows = currencies.map((c) => {
    const r = rates.find((x) => x.currency === c);
    return {
      currency: c,
      entities: entityRows.filter((e) => e.currency === c).map((e) => e.code),
      closing: r?.closing ?? "",
      average: r?.average ?? "",
      historical: r?.historical ?? "",
      source: r?.source ?? null,
    };
  });

  return (
    <>
      {header}
      {currencies.length === 0 ? (
        <Card className="items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
            <Coins className="size-6" />
          </div>
          <p className="font-medium">No foreign currencies</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Every active entity reports in {current.presentationCurrency}, so no translation is needed.
          </p>
        </Card>
      ) : (
        <FxForm
          periodId={selected.id}
          rows={rows}
          presentation={current.presentationCurrency}
          editable={can(current.role, "fx.manage") && selected.status === "open"}
        />
      )}
    </>
  );
}
