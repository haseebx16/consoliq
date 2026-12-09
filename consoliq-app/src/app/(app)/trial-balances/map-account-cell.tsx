"use client";

import { useMemo, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { bestMatches } from "@/lib/account-match";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { createGroupAccountAndMap, mapEntityAccount } from "./actions";

type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
type Account = { id: string; code: string; name: string; type: string; isIntercompany: boolean };

const TYPE_LABELS: Record<AccountType, string> = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expenses",
};

function parseAccountType(value: string): AccountType {
  return value in TYPE_LABELS ? (value as AccountType) : "asset";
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
  onMapped: (groupAccountId: string | null, groupIsIc: boolean, extraAccount?: Account) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [createOpen, setCreateOpen] = useState(false);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const matches = useMemo(
    () => bestMatches({ code: localCode, name: localName }, accounts, 4),
    [localCode, localName, accounts],
  );
  const best = matches[0];
  const ga = groupAccountId ? accountById.get(groupAccountId) : undefined;

  function mapTo(id: string | null) {
    const next = id ? accountById.get(id) : undefined;
    onMapped(id, next?.isIntercompany ?? false);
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
    <div className="space-y-1.5">
      {!groupAccountId && best && (
        <button
          type="button"
          disabled={pending}
          onClick={() => mapTo(best.account.id)}
          className="flex w-full items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-start text-xs hover:bg-primary/10"
          title={best.reason}
        >
          <span className="min-w-0 truncate">
            <span className="font-semibold text-primary">{best.pct}% match</span>
            <span className="text-muted-foreground"> · {best.account.code} {best.account.name}</span>
          </span>
          <span className="shrink-0 font-medium text-primary">Use</span>
        </button>
      )}
      <div className="flex gap-1">
        <select
          className={`h-7 min-w-0 flex-1 rounded-md border bg-transparent px-1.5 text-xs ${
            !groupAccountId ? "border-amber-400" : ""
          }`}
          value={groupAccountId ?? ""}
          disabled={pending}
          onChange={(e) => mapTo(e.target.value || null)}
        >
          <option value="">Select group account…</option>
          {matches.length > 0 && (
            <optgroup label="Suggested matches">
              {matches.map((m) => (
                <option key={m.account.id} value={m.account.id}>
                  {m.pct}% · {m.account.code} · {m.account.name}
                </option>
              ))}
            </optgroup>
          )}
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
        </select>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          title="Create new group account"
          disabled={pending}
          onClick={() => setCreateOpen(true)}
        >
          <Plus />
        </Button>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create group account</DialogTitle>
            <DialogDescription>
              No good match for local <span className="font-mono">{localCode}</span> · {localName}. Create a new
              global account and map it here.
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const code = String(fd.get("code") ?? "");
              const name = String(fd.get("name") ?? "");
              const type = parseAccountType(String(fd.get("type") ?? "asset"));
              const isIntercompany = fd.get("isIntercompany") === "on";
              startTransition(async () => {
                const res = await createGroupAccountAndMap(tbId, entityAccountId, {
                  code,
                  name,
                  type,
                  isIntercompany,
                });
                if (!res.ok) return void toast.error(res.error);
                toast.success(res.message);
                onMapped(res.data!.groupAccountId, isIntercompany, {
                  id: res.data!.groupAccountId,
                  code,
                  name,
                  type,
                  isIntercompany,
                });
                setCreateOpen(false);
              });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="new-code">Code</Label>
              <Input id="new-code" name="code" defaultValue={localCode} required className="font-mono" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-name">Name</Label>
              <Input id="new-name" name="name" defaultValue={localName} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-type">Type</Label>
              <NativeSelect id="new-type" name="type" defaultValue="asset">
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="isIntercompany" className="size-4 accent-primary" />
              Intercompany account
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Creating…" : "Create & map"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
