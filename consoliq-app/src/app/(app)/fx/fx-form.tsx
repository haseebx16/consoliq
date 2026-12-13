"use client";

import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useT } from "@/i18n/provider";
import { useAction } from "@/hooks/use-action";
import { autoFillLatestFxRates, saveFxRates } from "./actions";

type Row = {
  currency: string;
  entities: string[];
  closing: string;
  average: string;
  historical: string;
  source: "manual" | "auto" | null;
};

export function FxForm({
  periodId,
  rows,
  presentation,
  editable,
}: {
  periodId: string;
  rows: Row[];
  presentation: string;
  editable: boolean;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const { t } = useT();
  const missing = rows.filter((r) => !r.closing).length;
  // Uncontrolled inputs keep typed values after RSC refresh unless we remount.
  const formKey = rows.map((r) => `${r.currency}:${r.closing}:${r.average}:${r.historical}:${r.source}`).join("|");

  return (
    <form key={formKey} action={(fd) => run(() => saveFxRates(fd), () => router.refresh())}>
      <input type="hidden" name="periodId" value={periodId} />
      <Card className="gap-0 p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="ps-4">Currency</TableHead>
              <TableHead>Used by</TableHead>
              <TableHead>Closing rate</TableHead>
              <TableHead>Average rate</TableHead>
              <TableHead>Historical rate</TableHead>
              <TableHead>Source</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.currency}>
                <TableCell className="ps-4">
                  <input type="hidden" name="currency" value={r.currency} />
                  <div className="font-semibold">{r.currency}</div>
                  <div className="text-xs text-muted-foreground">
                    1 {r.currency} = x {presentation}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {r.entities.map((e) => (
                      <Badge key={e} variant="outline" className="font-mono">
                        {e}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                {(["closing", "average", "historical"] as const).map((k) => (
                  <TableCell key={k}>
                    <Input
                      name={`${k}_${r.currency}`}
                      defaultValue={r[k] ? String(Number(r[k])) : ""}
                      inputMode="decimal"
                      placeholder="0.0000"
                      className="w-32 tabular-nums"
                      disabled={!editable}
                      required
                    />
                  </TableCell>
                ))}
                <TableCell>
                  {!r.closing ? (
                    <Badge variant="destructive">Missing</Badge>
                  ) : r.source === "auto" ? (
                    <Badge>Auto</Badge>
                  ) : (
                    <Badge variant="outline">Manual</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
          <p className="text-sm text-muted-foreground">
            {missing
              ? missing === 1
                ? t("fx.missingOne")
                : t("fx.missing", { n: missing })
              : t("fx.allEntered")}
          </p>
          {editable ? (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => run(() => autoFillLatestFxRates(periodId), () => router.refresh())}
              >
                {pending ? t("fx.fetching") : t("fx.autoFill")}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? t("fx.saving") : t("fx.save")}
              </Button>
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">{t("common.readOnly")}</span>
          )}
        </div>
      </Card>
    </form>
  );
}
