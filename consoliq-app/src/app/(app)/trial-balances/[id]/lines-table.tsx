"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { NumericInput } from "@/components/numeric-input";
import { TextInput } from "@/components/text-input";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount } from "@/lib/format";
import { updateTbLine } from "../actions";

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

function moneyDisplay(v: string) {
  return Number(v) ? String(Number(v)) : "";
}

export function LinesTable({
  tbId,
  canEditValues,
  lines: initialLines,
  accounts,
}: {
  tbId: string;
  editable?: boolean;
  canEditValues: boolean;
  lines: Line[];
  accounts: Account[];
  partners?: { id: string; code: string; name: string }[];
}) {
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState(initialLines);
  const [pending, startTransition] = useTransition();
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  useEffect(() => {
    setLines(initialLines);
  }, [initialLines]);

  const visible = lines.filter((l) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return l.code.toLowerCase().includes(q) || l.name.toLowerCase().includes(q);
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
    run(() => updateTbLine(tbId, line.id, { [field]: value }));
  }

  return (
    <Card className="gap-0 p-0">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <p className="text-sm text-muted-foreground">
          {lines.length} line{lines.length === 1 ? "" : "s"}
        </p>
        <div className="relative ms-auto w-64">
          <Search className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search accounts" className="ps-8" />
        </div>
      </div>
      <div className={pending ? "pointer-events-none opacity-70" : ""}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28 ps-4">Code</TableHead>
              <TableHead>Local account</TableHead>
              <TableHead className="w-32 text-right">Debit</TableHead>
              <TableHead className="w-32 text-right">Credit</TableHead>
              <TableHead className="w-32">IC partner</TableHead>
              <TableHead>Group account</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  Nothing to show.
                </TableCell>
              </TableRow>
            )}
            {visible.map((l) => {
              const ga = l.groupAccountId ? accountById.get(l.groupAccountId) : undefined;
              return (
                <TableRow key={l.id}>
                  <TableCell className="ps-4">
                    {canEditValues ? (
                      <NumericInput
                        integer
                        className="h-7 font-mono text-xs"
                        defaultValue={l.code}
                        key={`${l.id}-code-${l.code}`}
                        onBlur={(e) => {
                          const next = e.target.value.trim() || l.code;
                          patchLocal(l.id, { code: next });
                          saveField(l, "code", next);
                        }}
                      />
                    ) : (
                      <span className="font-mono text-xs">{l.code}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {canEditValues ? (
                      <TextInput
                        className="h-7"
                        defaultValue={l.name}
                        key={`${l.id}-name-${l.name}`}
                        onBlur={(e) => {
                          const next = e.target.value.trim() || l.name;
                          patchLocal(l.id, { name: next });
                          saveField(l, "name", next);
                        }}
                      />
                    ) : (
                      <span className="max-w-64 truncate">{l.name}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {canEditValues ? (
                      <NumericInput
                        className="h-7 text-right tabular-nums"
                        defaultValue={moneyDisplay(l.debit)}
                        key={`${l.id}-dr-${l.debit}`}
                        onBlur={(e) => {
                          const v = e.target.value.replace(/,/g, "");
                          patchLocal(l.id, { debit: v || "0" });
                          saveField(l, "debit", v);
                        }}
                      />
                    ) : (
                      <span className="block text-right tabular-nums">
                        {Number(l.debit) ? formatAmount(l.debit) : ""}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {canEditValues ? (
                      <NumericInput
                        className="h-7 text-right tabular-nums"
                        defaultValue={moneyDisplay(l.credit)}
                        key={`${l.id}-cr-${l.credit}`}
                        onBlur={(e) => {
                          const v = e.target.value.replace(/,/g, "");
                          patchLocal(l.id, { credit: v || "0" });
                          saveField(l, "credit", v);
                        }}
                      />
                    ) : (
                      <span className="block text-right tabular-nums">
                        {Number(l.credit) ? formatAmount(l.credit) : ""}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{l.partnerCode ?? "—"}</TableCell>
                  <TableCell>
                    {ga ? (
                      <span className="text-sm">
                        <span className="font-mono text-xs text-muted-foreground">{ga.code}</span> {ga.name}
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">Map on Account mapping</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}