"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAction } from "@/hooks/use-action";
import { saveFxRates } from "./actions";

type Row = { currency: string; entities: string[]; closing: string; average: string; historical: string };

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
  const { pending, run } = useAction();
  const missing = rows.filter((r) => !r.closing).length;

  return (
    <form action={(fd) => run(() => saveFxRates(fd))}>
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
              <TableHead>Status</TableHead>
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
                  {r.closing ? <Badge>Entered</Badge> : <Badge variant="destructive">Missing</Badge>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="flex items-center justify-between border-t px-4 py-3">
          <p className="text-sm text-muted-foreground">
            {missing ? `${missing} currenc${missing === 1 ? "y" : "ies"} missing rates` : "All rates entered for this period"}
          </p>
          {editable ? (
            <Button type="submit" disabled={pending}>
              {pending ? "Saving..." : "Save rates"}
            </Button>
          ) : (
            <span className="text-sm text-muted-foreground">Read only</span>
          )}
        </div>
      </Card>
    </form>
  );
}
