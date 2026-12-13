"use client";

import { useRef, useState } from "react";
import { FileUp, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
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
import { useAction } from "@/hooks/use-action";
import { DEFAULT_RATE_TYPE, SYSTEM_TAG_LABELS } from "@/lib/coa-template";
import { deleteGroupAccount, importChart, loadStarterChart, saveGroupAccount } from "./actions";

type AccountType = keyof typeof DEFAULT_RATE_TYPE;
type SystemTag = keyof typeof SYSTEM_TAG_LABELS;
type TakenTag = { tag: SystemTag; id: string };

type AccountValues = {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  category: string | null;
  rateType: "closing" | "average" | "historical";
  isIntercompany: boolean;
  systemTag: SystemTag | null;
};

export function ChartToolbar({ empty, takenTags }: { empty: boolean; takenTags: TakenTag[] }) {
  const { pending, run } = useAction();
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <Button variant="outline" disabled={pending} onClick={() => run(() => loadStarterChart())}>
        <Sparkles />
        {empty ? "Load IFRS starter chart" : "Add missing starter accounts"}
      </Button>
      <Button variant="outline" disabled={pending} onClick={() => fileRef.current?.click()}>
        <FileUp />
        Import Excel
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const fd = new FormData();
          fd.set("file", file);
          run(() => importChart(fd));
          e.target.value = "";
        }}
      />
      <AccountDialog takenTags={takenTags} />
    </>
  );
}

export function AccountDialog({
  takenTags,
  account,
  open: controlledOpen,
  onOpenChange,
}: {
  takenTags: TakenTag[];
  account?: AccountValues;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const { pending, run } = useAction();
  const [type, setType] = useState<AccountType>(account?.type ?? "asset");
  const [rateType, setRateType] = useState(account?.rateType ?? DEFAULT_RATE_TYPE[account?.type ?? "asset"]);

  return (
    <>
      {!account && (
        <Button onClick={() => setOpen(true)}>
          <Plus />
          Add account
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{account ? `Edit ${account.code}` : "Add group account"}</DialogTitle>
            <DialogDescription>
              Local accounts from trial balances map into these group accounts during the close.
            </DialogDescription>
          </DialogHeader>
          <form action={(fd) => run(() => saveGroupAccount(fd), () => setOpen(false))} className="grid gap-4">
            {account && <input type="hidden" name="id" value={account.id} />}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="code">Code</Label>
                <Input id="code" name="code" defaultValue={account?.code} required />
              </div>
              <div className="col-span-2 space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" defaultValue={account?.name} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="type">Type</Label>
                <NativeSelect
                  id="type"
                  name="type"
                  value={type}
                  onChange={(e) => {
                    const t = e.target.value as AccountType;
                    setType(t);
                    setRateType(DEFAULT_RATE_TYPE[t]);
                  }}
                >
                  <option value="asset">Asset</option>
                  <option value="liability">Liability</option>
                  <option value="equity">Equity</option>
                  <option value="revenue">Revenue</option>
                  <option value="expense">Expense</option>
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="rateType">FX translation rate</Label>
                <NativeSelect
                  id="rateType"
                  name="rateType"
                  value={rateType}
                  onChange={(e) => setRateType(e.target.value as typeof rateType)}
                >
                  <option value="closing">Closing rate</option>
                  <option value="average">Average rate</option>
                  <option value="historical">Historical rate</option>
                </NativeSelect>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="category">Statement category</Label>
              <Input
                id="category"
                name="category"
                defaultValue={account?.category ?? ""}
                placeholder="e.g. Current assets"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="systemTag">System role (used by the consolidation engine)</Label>
              <NativeSelect id="systemTag" name="systemTag" defaultValue={account?.systemTag ?? ""}>
                <option value="">None</option>
                {(Object.keys(SYSTEM_TAG_LABELS) as SystemTag[]).map((tag) => {
                  const takenBy = takenTags.find((t) => t.tag === tag && t.id !== account?.id);
                  return (
                    <option key={tag} value={tag} disabled={Boolean(takenBy)}>
                      {SYSTEM_TAG_LABELS[tag]}
                      {takenBy ? " (assigned)" : ""}
                    </option>
                  );
                })}
              </NativeSelect>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="isIntercompany"
                defaultChecked={account?.isIntercompany}
                className="size-4 accent-primary"
              />
              Intercompany account (balances are matched and eliminated)
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Save account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AccountRowEdit({ account, takenTags }: { account: AccountValues; takenTags: TakenTag[] }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  return (
    <div className="flex items-center justify-end gap-0.5">
      <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={`Edit ${account.code}`}>
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={pending}
        className="text-muted-foreground hover:text-destructive"
        aria-label={`Delete ${account.code}`}
        onClick={() => {
          if (confirm(`Delete group account ${account.code} ${account.name}? Linked local mappings will be cleared.`)) {
            run(() => deleteGroupAccount(account.id));
          }
        }}
      >
        <Trash2 />
      </Button>
      {open && <AccountDialog account={account} takenTags={takenTags} open={open} onOpenChange={setOpen} />}
    </div>
  );
}
