"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Send, Trash2, X } from "lucide-react";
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
import { deleteDraftJournal, reviewJournal, submitJournal } from "../actions";

export function JournalActions({
  journalId,
  status,
  periodOpen,
  canSubmit,
  canReview,
  canDelete,
  periodId,
}: {
  journalId: string;
  periodId: string;
  status: "draft" | "submitted" | "approved" | "rejected";
  periodOpen: boolean;
  canSubmit: boolean;
  canReview: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [dialog, setDialog] = useState<null | "reject">(null);
  const [comment, setComment] = useState("");

  if (!periodOpen) return <p className="text-sm text-muted-foreground">Period locked · read only</p>;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canSubmit && (status === "draft" || status === "rejected") && (
        <Button disabled={pending} onClick={() => run(() => submitJournal(journalId))}>
          <Send />
          Submit for review
        </Button>
      )}
      {canDelete && (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => {
            if (confirm("Delete this draft journal?")) {
              run(() => deleteDraftJournal(journalId), () => router.push(`/journals?period=${periodId}`));
            }
          }}
        >
          <Trash2 />
          Delete
        </Button>
      )}
      {canReview && status === "submitted" && (
        <>
          <Button variant="outline" disabled={pending} onClick={() => setDialog("reject")}>
            <X />
            Reject
          </Button>
          <Button disabled={pending} onClick={() => run(() => reviewJournal(journalId, "approve"))}>
            <Check />
            Approve
          </Button>
        </>
      )}

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject journal</DialogTitle>
            <DialogDescription>The preparer will see your reason and can correct and resubmit.</DialogDescription>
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
                run(() => reviewJournal(journalId, "reject", comment), () => {
                  setDialog(null);
                  setComment("");
                })
              }
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
