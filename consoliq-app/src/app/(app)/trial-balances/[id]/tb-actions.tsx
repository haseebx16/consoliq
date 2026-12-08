"use client";

import { useState } from "react";
import { Check, RotateCcw, Send, Wand2, X } from "lucide-react";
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
import { autoMapByCode, reopenTrialBalance, reviewTrialBalance, submitTrialBalance } from "../actions";
import { AiMapButton } from "./ai-map-dialog";

export function TbActions({
  tbId,
  status,
  periodOpen,
  canSubmit,
  canMap,
  canReview,
  unmapped,
}: {
  tbId: string;
  status: "draft" | "submitted" | "approved" | "rejected";
  periodOpen: boolean;
  canSubmit: boolean;
  canMap: boolean;
  canReview: boolean;
  unmapped: number;
}) {
  const { pending, run } = useAction();
  const [dialog, setDialog] = useState<null | "reject" | "reopen">(null);
  const [comment, setComment] = useState("");

  if (!periodOpen) return <p className="text-sm text-muted-foreground">Period locked · read only</p>;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canMap && unmapped > 0 && (
        <>
          <Button variant="outline" disabled={pending} onClick={() => run(() => autoMapByCode(tbId))}>
            <Wand2 />
            Map matching codes
          </Button>
          <AiMapButton tbId={tbId} disabled={pending} />
        </>
      )}
      {canSubmit && (
        <Button disabled={pending || unmapped > 0} onClick={() => run(() => submitTrialBalance(tbId))} title={unmapped ? "Map all accounts first" : undefined}>
          <Send />
          Submit for review
        </Button>
      )}
      {canReview && status === "submitted" && (
        <>
          <Button variant="outline" disabled={pending} onClick={() => setDialog("reject")}>
            <X />
            Reject
          </Button>
          <Button disabled={pending} onClick={() => run(() => reviewTrialBalance(tbId, "approve"))}>
            <Check />
            Approve
          </Button>
        </>
      )}
      {canReview && status === "approved" && (
        <Button variant="outline" disabled={pending} onClick={() => setDialog("reopen")}>
          <RotateCcw />
          Reopen
        </Button>
      )}

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog === "reject" ? "Reject trial balance" : "Reopen trial balance"}</DialogTitle>
            <DialogDescription>
              {dialog === "reject"
                ? "The preparer will see your reason and can correct and resubmit."
                : "The trial balance goes back to the preparer for changes. This is recorded in the audit log."}
            </DialogDescription>
          </DialogHeader>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Reason" rows={4} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending || comment.trim().length < 3}
              onClick={() =>
                run(
                  () =>
                    dialog === "reject"
                      ? reviewTrialBalance(tbId, "reject", comment)
                      : reopenTrialBalance(tbId, comment),
                  () => {
                    setDialog(null);
                    setComment("");
                  },
                )
              }
            >
              {dialog === "reject" ? "Reject" : "Reopen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
