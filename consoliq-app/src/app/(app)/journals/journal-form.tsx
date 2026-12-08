"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAction } from "@/hooks/use-action";
import { formatAmount } from "@/lib/format";
import { saveJournal } from "./actions";

type Account = { id: string; code: string; name: string; type: string };
type Entity = { id: string; code: string; name: string };
type Line = {
  key: string;
  groupAccountId: string;
  entityId: string;
  debit: string;
  credit: string;
  memo: string;
};

const emptyLine = (): Line => ({
  key: crypto.randomUUID(),
  groupAccountId: "",
  entityId: "",
  debit: "",
  credit: "",
  memo: "",
});

const TYPE_LABELS: Record<string, string> = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expenses",
};

export function JournalForm({
  periodId,
  accounts,
  entities,
  journal,
}: {
  periodId: string;
  accounts: Account[];
  entities: Entity[];
  journal?: {
    id: string;
    description: string;
    lines: {
      groupAccountId: string;
      entityId: string | null;
      debit: string;
      credit: string;
      memo: string | null;
    }[];
  };
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [description, setDescription] = useState(journal?.description ?? "");
  const [lines, setLines] = useState<Line[]>(
    journal?.lines.map((l) => ({
      key: crypto.randomUUID(),
      groupAccountId: l.groupAccountId,
      entityId: l.entityId ?? "",
      debit: Number(l.debit) ? String(Number(l.debit)) : "",
      credit: Number(l.credit) ? String(Number(l.credit)) : "",
      memo: l.memo ?? "",
    })) ?? [emptyLine(), emptyLine()],
  );

  const totals = useMemo(() => {
    let dr = new Decimal(0);
    let cr = new Decimal(0);
    for (const l of lines) {
      try {
        if (l.debit) dr = dr.plus(l.debit.replace(/,/g, ""));
        if (l.credit) cr = cr.plus(l.credit.replace(/,/g, ""));
      } catch {
        /* ignore while typing */
      }
    }
    return { dr, cr, diff: dr.minus(cr) };
  }, [lines]);

  function update(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  return (
    <form
      action={(fd) =>
        run(() => saveJournal(fd), (id) => {
          router.push(id ? `/journals/${id}` : journal ? `/journals/${journal.id}` : "/journals");
        })
      }
      className="space-y-6"
    >
      {journal && <input type="hidden" name="id" value={journal.id} />}
      <input type="hidden" name="periodId" value={periodId} />
      <input type="hidden" name="lineCount" value={lines.length} />

      <Card className="gap-4 p-4">
        <div className="space-y-2">
          <Label htmlFor="description">Description</Label>
          <Input
            id="description"
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Accrue group audit fee"
            required
          />
        </div>
      </Card>

      <Card className="gap-0 p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <h2 className="font-semibold">Lines</h2>
            <p className="text-xs text-muted-foreground">
              Paste from Excel: account code, entity code, debit, credit, memo (tab-separated).
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setLines((p) => [...p, emptyLine()])}>
            <Plus />
            Add line
          </Button>
        </div>
        <Table
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (!text.includes("\t") && !text.includes("\n")) return;
            e.preventDefault();
            const pasted = text
              .trim()
              .split(/\r?\n/)
              .map((row) => row.split("\t").map((c) => c.trim()))
              .filter((cols) => cols.some(Boolean));
            if (!pasted.length) return;
            setLines((prev) => {
              const next = [...prev];
              for (const cols of pasted) {
                const [codeOrName, entityCode, debit, credit, memo] = cols;
                const account =
                  accounts.find((a) => a.code === codeOrName) ??
                  accounts.find((a) => a.code.toLowerCase() === codeOrName?.toLowerCase()) ??
                  accounts.find((a) => a.name.toLowerCase() === codeOrName?.toLowerCase());
                const entity = entities.find(
                  (en) => en.code.toLowerCase() === (entityCode ?? "").toLowerCase(),
                );
                const line = emptyLine();
                line.groupAccountId = account?.id ?? "";
                line.entityId = entity?.id ?? "";
                line.debit = debit && Number(debit.replace(/,/g, "")) ? debit.replace(/,/g, "") : "";
                line.credit = credit && Number(credit.replace(/,/g, "")) ? credit.replace(/,/g, "") : "";
                line.memo = memo ?? "";
                next.push(line);
              }
              return next.filter((l, i, arr) => {
                // drop trailing empties that were placeholders if we pasted into empty form
                if (arr.length <= 2) return true;
                return l.groupAccountId || l.debit || l.credit || l.memo;
              });
            });
          }}
        >
          <TableHeader>
            <TableRow>
              <TableHead className="ps-4">Group account</TableHead>
              <TableHead className="w-40">Entity (optional)</TableHead>
              <TableHead className="w-32 text-right">Debit</TableHead>
              <TableHead className="w-32 text-right">Credit</TableHead>
              <TableHead>Memo</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => (
              <TableRow key={l.key}>
                <TableCell className="ps-4">
                  <NativeSelect
                    name={`line_${i}_account`}
                    value={l.groupAccountId}
                    onChange={(e) => update(l.key, { groupAccountId: e.target.value })}
                    required
                    className="w-full min-w-56"
                  >
                    <option value="">Select account…</option>
                    {Object.entries(TYPE_LABELS).map(([type, label]) => (
                      <optgroup key={type} label={label}>
                        {accounts
                          .filter((a) => a.type === type)
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.code} · {a.name}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </NativeSelect>
                </TableCell>
                <TableCell>
                  <NativeSelect
                    name={`line_${i}_entity`}
                    value={l.entityId}
                    onChange={(e) => update(l.key, { entityId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">Group</option>
                    {entities.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.code}
                      </option>
                    ))}
                  </NativeSelect>
                </TableCell>
                <TableCell>
                  <Input
                    name={`line_${i}_debit`}
                    value={l.debit}
                    onChange={(e) => update(l.key, { debit: e.target.value, credit: e.target.value ? "" : l.credit })}
                    className="text-right tabular-nums"
                    inputMode="decimal"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    name={`line_${i}_credit`}
                    value={l.credit}
                    onChange={(e) => update(l.key, { credit: e.target.value, debit: e.target.value ? "" : l.debit })}
                    className="text-right tabular-nums"
                    inputMode="decimal"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    name={`line_${i}_memo`}
                    value={l.memo}
                    onChange={(e) => update(l.key, { memo: e.target.value })}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={lines.length <= 2}
                    onClick={() => setLines((p) => p.filter((x) => x.key !== l.key))}
                  >
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            <TableRow className="bg-muted/40 font-medium">
              <TableCell colSpan={2} className="ps-4">
                Totals
                {!totals.diff.isZero() && (
                  <span className="ms-2 text-xs font-normal text-destructive">
                    Out by {formatAmount(totals.diff.abs())}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatAmount(totals.dr)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatAmount(totals.cr)}</TableCell>
              <TableCell colSpan={2} />
            </TableRow>
          </TableBody>
        </Table>
      </Card>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || totals.diff.abs().gt(0.01)}>
          {pending ? "Saving..." : "Save draft"}
        </Button>
      </div>
    </form>
  );
}
