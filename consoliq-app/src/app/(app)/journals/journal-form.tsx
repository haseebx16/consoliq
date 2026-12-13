"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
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
  presentation,
  journal,
  extraActions,
}: {
  periodId: string;
  accounts: Account[];
  entities: Entity[];
  presentation: string;
  extraActions?: React.ReactNode;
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

  const out = totals.diff.abs().gt(0.01);

  return (
    <form
      action={(fd) =>
        run(() => saveJournal(fd), (id) => {
          const next = id ?? journal?.id;
          router.push(next ? `/journals?period=${periodId}&id=${next}` : `/journals?period=${periodId}`);
        })
      }
    >
      {journal && <input type="hidden" name="id" value={journal.id} />}
      <input type="hidden" name="periodId" value={periodId} />
      <input type="hidden" name="lineCount" value={lines.length} />

      <div className="border-b px-6 py-5">
        <Input
          id="description"
          name="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="New adjustment"
          required
          className="h-11 border-0 bg-transparent px-0 text-xl font-semibold shadow-none focus-visible:ring-0"
        />
      </div>

      <div
        className="overflow-x-auto"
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
              const entity = entities.find((en) => en.code.toLowerCase() === (entityCode ?? "").toLowerCase());
              const line = emptyLine();
              line.groupAccountId = account?.id ?? "";
              line.entityId = entity?.id ?? "";
              line.debit = debit && Number(debit.replace(/,/g, "")) ? debit.replace(/,/g, "") : "";
              line.credit = credit && Number(credit.replace(/,/g, "")) ? credit.replace(/,/g, "") : "";
              line.memo = memo ?? "";
              next.push(line);
            }
            return next.filter((l, _, arr) => {
              if (arr.length <= 2) return true;
              return l.groupAccountId || l.debit || l.credit || l.memo;
            });
          });
        }}
      >
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <th className="w-28 px-6 py-3 font-medium">Entity</th>
              <th className="w-56 px-3 py-3 font-medium">Account</th>
              <th className="w-[40%] min-w-64 px-3 py-3 font-medium">Description</th>
              <th className="w-32 px-3 py-3 text-right font-medium">Debit</th>
              <th className="w-32 px-3 py-3 text-right font-medium">Credit</th>
              <th className="w-12 px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.key} className="border-b last:border-0">
                <td className="px-6 py-3 align-middle">
                  <NativeSelect
                    name={`line_${i}_entity`}
                    value={l.entityId}
                    onChange={(e) => update(l.key, { entityId: e.target.value })}
                    className="w-24"
                  >
                    <option value="">Group</option>
                    {entities.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.code}
                      </option>
                    ))}
                  </NativeSelect>
                </td>
                <td className="px-3 py-3 align-middle">
                  <NativeSelect
                    name={`line_${i}_account`}
                    value={l.groupAccountId}
                    onChange={(e) => update(l.key, { groupAccountId: e.target.value })}
                    required
                    className="w-full"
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
                </td>
                <td className="px-3 py-3 align-middle">
                  <Input
                    name={`line_${i}_memo`}
                    value={l.memo}
                    onChange={(e) => update(l.key, { memo: e.target.value })}
                    placeholder="Optional"
                    className="min-w-64 w-full"
                  />
                </td>
                <td className="px-3 py-3 align-middle">
                  <Input
                    name={`line_${i}_debit`}
                    value={l.debit}
                    onChange={(e) => update(l.key, { debit: e.target.value, credit: e.target.value ? "" : l.credit })}
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    placeholder="0"
                  />
                </td>
                <td className="px-3 py-3 align-middle">
                  <Input
                    name={`line_${i}_credit`}
                    value={l.credit}
                    onChange={(e) => update(l.key, { credit: e.target.value, debit: e.target.value ? "" : l.debit })}
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    placeholder="0"
                  />
                </td>
                <td className="px-3 py-3 align-middle">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={lines.length <= 1}
                    onClick={() => setLines((p) => (p.length <= 1 ? p : p.filter((x) => x.key !== l.key)))}
                    aria-label="Remove line"
                  >
                    <Trash2 />
                  </Button>
                </td>
              </tr>
            ))}
            <tr className="bg-muted/40">
              <td colSpan={3} className="px-6 py-4 font-medium">
                Total ({presentation})
              </td>
              <td className="px-3 py-4 text-right font-semibold tabular-nums">{formatAmount(totals.dr)}</td>
              <td className="px-3 py-4 text-right font-semibold tabular-nums">{formatAmount(totals.cr)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2">
          {out && (
            <span className="rounded-full bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive">
              Out of balance by {formatAmount(totals.diff.abs())}
            </span>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => setLines((p) => [...p, emptyLine()])}>
            <Plus />
            Add line
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {extraActions}
          <Button type="submit" disabled={pending || out}>
            {pending ? "Saving..." : "Save draft"}
          </Button>
        </div>
      </div>
    </form>
  );
}
