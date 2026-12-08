"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useAction } from "@/hooks/use-action";
import { createPeriod, setPeriodLock } from "./actions";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function CreatePeriodDialog() {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  const now = new Date();

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        New period
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New reporting period</DialogTitle>
            <DialogDescription>
              Monthly periods, plus SAP-style special periods SP1–SP3 for post-close adjustments.
            </DialogDescription>
          </DialogHeader>
          <form action={(fd) => run(() => createPeriod(fd), () => setOpen(false))} className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="month">Month</Label>
                <NativeSelect id="month" name="month" defaultValue={now.getMonth() + 1}>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="year">Year</Label>
                <Input id="year" name="year" type="number" defaultValue={now.getFullYear()} required />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="specialPeriod">Special / adjustment period</Label>
              <NativeSelect id="specialPeriod" name="specialPeriod" defaultValue={0}>
                <option value={0}>Normal month (SP0)</option>
                <option value={1}>SP1 — first adjustment period</option>
                <option value={2}>SP2 — second adjustment period</option>
                <option value={3}>SP3 — third adjustment period</option>
              </NativeSelect>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PeriodLockButton({ periodId, lock }: { periodId: string; lock: boolean }) {
  const { pending, run } = useAction();
  return (
    <Button
      variant={lock ? "outline" : "ghost"}
      size="sm"
      disabled={pending}
      onClick={() => {
        const msg = lock
          ? "Lock this period? Nobody will be able to change its data."
          : "Unlock this period? This is recorded in the audit log.";
        if (confirm(msg)) run(() => setPeriodLock(periodId, lock));
      }}
    >
      {lock ? "Lock period" : "Unlock"}
    </Button>
  );
}
