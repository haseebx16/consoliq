"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { bestMatches } from "@/lib/account-match";
import { mapEntityAccount } from "./actions";
import { cn } from "@/lib/utils";

type Account = { id: string; code: string; name: string; type: string; isIntercompany: boolean };

const TYPE_LABELS: Record<string, string> = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expenses",
};

function pctClass(pct: number) {
  if (pct >= 90) return "text-emerald-600";
  if (pct >= 70) return "text-sky-600";
  return "text-amber-600";
}

export function MapAccountCell({
  tbId,
  entityAccountId,
  localCode,
  localName,
  groupAccountId,
  accounts,
  editable,
  onMapped,
}: {
  tbId: string;
  entityAccountId: string;
  localCode: string;
  localName: string;
  groupAccountId: string | null;
  accounts: Account[];
  editable: boolean;
  hideSuggestion?: boolean;
  onMapped: (groupAccountId: string | null, groupIsIc: boolean, extraAccount?: Account) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const root = useRef<HTMLDivElement>(null);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const scoreById = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of bestMatches({ code: localCode, name: localName }, accounts, 50)) {
      map.set(m.account.id, m.pct);
    }
    return map;
  }, [localCode, localName, accounts]);
  const ga = groupAccountId ? accountById.get(groupAccountId) : undefined;

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  function mapTo(id: string | null) {
    const next = id ? accountById.get(id) : undefined;
    onMapped(id, next?.isIntercompany ?? false);
    setOpen(false);
    startTransition(async () => {
      const res = await mapEntityAccount(tbId, entityAccountId, id);
      if (!res.ok) toast.error(res.error);
    });
  }

  if (!editable) {
    return ga ? (
      <span className="text-sm">
        <span className="font-mono text-xs text-muted-foreground">{ga.code}</span> {ga.name}
      </span>
    ) : (
      <span className="text-sm text-amber-600">Unmapped</span>
    );
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        disabled={pending}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex h-8 w-full items-center gap-2 rounded-md border bg-transparent px-2 text-start text-xs",
          !groupAccountId && "border-amber-400",
        )}
      >
        {ga && scoreById.has(ga.id) && (
          <span className={cn("shrink-0 font-semibold tabular-nums", pctClass(scoreById.get(ga.id)!))}>
            {scoreById.get(ga.id)}%
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">
          {ga ? (
            <>
              <span className="font-mono">{ga.code}</span> {ga.name}
            </>
          ) : (
            <span className="text-muted-foreground">Select group account…</span>
          )}
        </span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 max-h-64 w-full min-w-72 overflow-auto rounded-md border bg-popover py-1 text-xs shadow-md">
          <button
            type="button"
            className="flex w-full px-2 py-1.5 text-muted-foreground hover:bg-muted"
            onClick={() => mapTo(null)}
          >
            Clear
          </button>
          {Object.entries(TYPE_LABELS).map(([type, label]) => {
            const rows = accounts.filter((a) => a.type === type);
            if (!rows.length) return null;
            return (
              <div key={type}>
                <div className="px-2 py-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {label}
                </div>
                {rows.map((a) => {
                  const pct = scoreById.get(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => mapTo(a.id)}
                      className={cn(
                        "flex w-full items-center gap-2 px-2 py-1.5 text-start hover:bg-muted",
                        a.id === groupAccountId && "bg-muted",
                      )}
                    >
                      {pct != null && (
                        <span className={cn("w-8 shrink-0 font-semibold tabular-nums", pctClass(pct))}>{pct}%</span>
                      )}
                      <span className="min-w-0 truncate">
                        <span className="font-mono">{a.code}</span> {a.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}