"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { reviewTrialBalance } from "@/app/(app)/trial-balances/actions";
import { reviewJournal } from "@/app/(app)/journals/actions";

export function ReviewItemActions({
  kind,
  id,
  href,
  canAct,
}: {
  kind: "tb" | "journal";
  id: string;
  href: string;
  canAct: boolean;
}) {
  const { pending, run } = useAction();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [comment, setComment] = useState("");

  function approve() {
    if (kind === "tb") run(() => reviewTrialBalance(id, "approve"));
    else run(() => reviewJournal(id, "approve"));
  }

  function reject() {
    if (comment.trim().length < 3) return;
    if (kind === "tb") {
      run(() => reviewTrialBalance(id, "reject", comment), () => setRejectOpen(false));
    } else {
      run(() => reviewJournal(id, "reject", comment), () => setRejectOpen(false));
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <Link
        href={href}
        className="inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[0.8rem] font-medium hover:bg-muted"
      >
        Open <ExternalLink className="size-3.5" />
      </Link>
      {canAct && (
        <>
          <Button size="sm" disabled={pending} onClick={approve}>
            <Check />
            Approve
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => setRejectOpen(true)}>
            <X />
            Reject
          </Button>
          <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Reject submission</DialogTitle>
                <DialogDescription>Tell the preparer what needs to change.</DialogDescription>
              </DialogHeader>
              <Textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Reason for rejection…"
                rows={4}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setRejectOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" variant="destructive" disabled={pending || comment.trim().length < 3} onClick={reject}>
                  Reject
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
