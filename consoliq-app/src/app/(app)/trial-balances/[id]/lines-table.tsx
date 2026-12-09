"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount } from "@/lib/format";
import {
  addTbLine,
  deleteTbLine,
  setLinePartner,
  updateTbLine,
} from "../actions";
import { MapAccountCell } from "../map-account-cell";

type Line = {
  id: string;
  debit: string;
  credit: string;
  sourceRow: number | null;
  partnerId: string | null;
  partnerCode: string | null;
  accountId: string;
  code: string;
  name: string;
  groupAccountId: string | null;
  groupIsIc: boolean;
};
type Account = { id: string; code: string; name: string; type: string; isIntercompany: boolean };
type Partner = { id: string; code: string; name: string };

function moneyDisplay(v: string) {
  return Number(v) ? String(Number(v)) : "";
}

export function LinesTable({
  tbId,
  editable,
  canEditValues,
  lines: initialLines,
  accounts,
  partners,
}: {
  tbId: string;
  editable: boolean;
  canEditValues: boolean;
  lines: Line[];
  accounts: Account[];
  partners: Partner[];
}) {
  const [filter, setFilter] = useState<"all" | "unmapped" | "ic">("all");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState(initialLines);
  const [chart, setChart] = useState(accounts);
  const [pending, startTransition] = useTransition();
  const accountById = useMemo(() => new Map(chart.map((a) => [a.id, a])), [chart]);

  useEffect(() => {
    setLines(initialLines);
  }, [initialLines]);

  useEffect(() => {
    setChart(accounts);
  }, [accounts]);

  const visible = lines.filter((l) => {
    if (filter === "unmapped" && l.groupAccountId) return false;
    if (filter === "ic" && !l.partnerId && !l.groupIsIc) return false;
    if (query) {
      const q = query.toLowerCase();
      return l.code.toLowerCase().includes(q) || l.name.toLowerCase().includes(q);
    }
    return true;
  });

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else if (res.message) toast.success(res.message);
    });

  function patchLocal(id: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  function saveField(line: Line, field: "code" | "name" | "debit" | "credit", value: string) {
    const current =
      field === "code"
        ? line.code
        : field === "name"
          ? line.name
          : field === "debit"
            ? moneyDisplay(line.debit)
            : moneyDisplay(line.credit);
    if (value === current) return;
    run(() =>
      updateTbLine(tbId, line.id, {
        [field]: value,
      }),
    );
  }

  const unmappedCount = lines.filter((l) => !l.groupAccountId).length;
  const icCount = lines.filter((l) => l.partnerId || l.groupIsIc).length;
  const canEditGrid = editable && canEditValues;

  return (
    <Card className="gap-0 p-0">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <div className="flex rounded-lg bg-muted p-0.5 text-sm">
          {(
            [
              ["all", `All (${lines.length})`],
              ["unmapped", `Unmapped (${unmappedCount})`],
              ["ic", `Intercompany (${icCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`rounded-md px-3 py-1 transition-colors ${
                filter === key ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative ms-auto w-64">
          <Search className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search accounts" className="ps-8" />
        </div>
        {canEditGrid && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              run(async () => {
                const res = await addTbLine(tbId, { code: "NEW", name: "New account", debit: "0", credit: "0" });
                return res;
              })
            }
          >
            <Plus />
            Add row
          </Button>
        )}
      </div>
      {canEditGrid && (
        <p className="border-b bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
          Edit cells like a spreadsheet — change code, name, debit or credit and tab away to save. No need to re-upload the Excel file.
        </p>
      )}
      <div className={pending ? "pointer-events-none opacity-70" : ""}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28 ps-4">Code</TableHead>
              <TableHead>Local account</TableHead>
              <TableHead className="w-32 text-right">Debit</TableHead>
              <TableHead className="w-32 text-right">Credit</TableHead>
              <TableHead className="w-40">IC partner</TableHead>
              <TableHead className="w-96">Map to group account</TableHead>
              <TableHead className="w-16" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Nothing to show.
                </TableCell>
              </TableRow>
            )}
            {visible.map((l) => {
              const ga = l.groupAccountId ? accountById.get(l.groupAccountId) : undefined;
              const warning = !l.groupAccountId
                ? "Not mapped"
                : l.groupIsIc && !l.partnerId
                  ? "Intercompany account needs a partner entity"
                  : l.partnerId && !l.groupIsIc
                    ? "Has a partner but is mapped to a non-intercompany account"
                    : null;
              return (
                <TableRow key={l.id} className={!l.groupAccountId ? "bg-amber-50/60" : ""}>
                  <TableCell className="ps-4">
                    {canEditGrid ? (
                      <Input
                        className="h-7 font-mono text-xs"
                        defaultValue={l.code}
                        key={`${l.id}-code-${l.code}`}
                        onBlur={(e) => {
                          patchLocal(l.id, { code: e.target.value.trim() || l.code });
                          saveField(l, "code", e.target.value);
                        }}
                      />
                    ) : (
                      <span className="font-mono text-xs">{l.code}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {canEditGrid ? (
                      <Input
                        className="h-7"
                        defaultValue={l.name}
                        key={`${l.id}-name-${l.name}`}
                        onBlur={(e) => {
                          patchLocal(l.id, { name: e.target.value.trim() || l.name });
                          saveField(l, "name", e.target.value);
                        }}
                      />
                    ) : (
                      <span className="max-w-64 truncate">{l.name}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {canEditGrid ? (
                      <Input
                        className="h-7 text-right tabular-nums"
                        inputMode="decimal"
                        defaultValue={moneyDisplay(l.debit)}
                        key={`${l.id}-dr-${l.debit}`}
                        onBlur={(e) => {
                          const v = e.target.value.replace(/,/g, "");
                          patchLocal(l.id, { debit: v || "0" });
                          saveField(l, "debit", v);
                        }}
                      />
                    ) : (
                      <span className="block text-right tabular-nums">{Number(l.debit) ? formatAmount(l.debit) : ""}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {canEditGrid ? (
                      <Input
                        className="h-7 text-right tabular-nums"
                        inputMode="decimal"
                        defaultValue={moneyDisplay(l.credit)}
                        key={`${l.id}-cr-${l.credit}`}
                        onBlur={(e) => {
                          const v = e.target.value.replace(/,/g, "");
                          patchLocal(l.id, { credit: v || "0" });
                          saveField(l, "credit", v);
                        }}
                      />
                    ) : (
                      <span className="block text-right tabular-nums">{Number(l.credit) ? formatAmount(l.credit) : ""}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {editable ? (
                      <select
                        className="h-7 w-full rounded-md border bg-transparent px-1.5 text-xs"
                        value={l.partnerId ?? ""}
                        onChange={(e) => {
                          const partnerId = e.target.value || null;
                          patchLocal(l.id, {
                            partnerId,
                            partnerCode: partners.find((p) => p.id === partnerId)?.code ?? null,
                          });
                          run(() => setLinePartner(tbId, l.id, partnerId));
                        }}
                      >
                        <option value="">—</option>
                        {partners.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-mono text-xs">{l.partnerCode ?? "—"}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <MapAccountCell
                      tbId={tbId}
                      entityAccountId={l.accountId}
                      localCode={l.code}
                      localName={l.name}
                      groupAccountId={l.groupAccountId}
                      accounts={chart}
                      editable={editable}
                      onMapped={(groupAccountId, groupIsIc, extra) => {
                        if (extra) setChart((prev) => (prev.some((a) => a.id === extra.id) ? prev : [...prev, extra]));
                        patchLocal(l.id, { groupAccountId, groupIsIc });
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      {warning ? (
                        <span title={warning}>
                          <AlertTriangle className="size-4 text-amber-500" />
                        </span>
                      ) : (
                        <CheckCircle2 className="size-4 text-primary" />
                      )}
                      {canEditGrid && (
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={pending}
                          onClick={() => {
                            if (confirm(`Remove account ${l.code}?`)) {
                              setLines((prev) => prev.filter((x) => x.id !== l.id));
                              run(() => deleteTbLine(tbId, l.id));
                            }
                          }}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {accounts.length === 0 && (
        <p className="border-t px-4 py-3 text-sm text-amber-700">
          The group chart of accounts is empty. Set it up under Chart of accounts before mapping.
        </p>
      )}
    </Card>
  );
}
