"use client";

import { useState } from "react";
import { Check, Send, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { deleteDraftNote, reviewNote, submitNote, updateNoteContent } from "./actions";

function StatusBadge({ status }: { status: string }) {
  if (status === "approved") return <Badge>Approved</Badge>;
  if (status === "submitted") return <Badge className="bg-sky-600 text-white">Awaiting approval</Badge>;
  if (status === "rejected") return <Badge variant="destructive">Rejected</Badge>;
  return <Badge variant="secondary">Draft</Badge>;
}

export function NoteCard({
  note,
  periodOpen,
  canEdit,
  canReview,
}: {
  note: {
    id: string;
    content: string;
    status: "draft" | "submitted" | "approved" | "rejected";
    accountLabel: string;
    creatorName: string;
    createdAt: string;
    reviewerName: string | null;
    reviewedAt: string | null;
    isCreator: boolean;
  };
  periodOpen: boolean;
  canEdit: boolean;
  canReview: boolean;
}) {
  const { pending, run } = useAction();
  const [content, setContent] = useState(note.content);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [comment, setComment] = useState("");
  const editable = periodOpen && canEdit && (note.status === "draft" || note.status === "rejected");
  const dirty = content !== note.content;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">{note.accountLabel}</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Drafted by {note.creatorName} · {new Date(note.createdAt).toLocaleString()}
            {note.reviewerName ? ` · reviewed by ${note.reviewerName}` : ""}
          </p>
        </div>
        <StatusBadge status={note.status} />
      </CardHeader>
      <CardContent className="space-y-4">
        {editable ? (
          <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={6} />
        ) : (
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{note.content}</p>
        )}

        {periodOpen && (
          <div className="flex flex-wrap gap-2">
            {editable && dirty && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => run(() => updateNoteContent(note.id, content))}
              >
                Save edits
              </Button>
            )}
            {editable && (
              <>
                <Button size="sm" disabled={pending || dirty} onClick={() => run(() => submitNote(note.id))}>
                  <Send />
                  Submit for approval
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    if (confirm("Delete this draft note?")) run(() => deleteDraftNote(note.id));
                  }}
                >
                  <Trash2 />
                  Delete
                </Button>
              </>
            )}
            {canReview && note.status === "submitted" && !note.isCreator && (
              <>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => setRejectOpen(true)}>
                  <X />
                  Reject
                </Button>
                <Button size="sm" disabled={pending} onClick={() => run(() => reviewNote(note.id, "approve"))}>
                  <Check />
                  Approve
                </Button>
              </>
            )}
          </div>
        )}
      </CardContent>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject note</DialogTitle>
            <DialogDescription>The author can edit and resubmit.</DialogDescription>
          </DialogHeader>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Reason" rows={3} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending || comment.trim().length < 3}
              onClick={() =>
                run(() => reviewNote(note.id, "reject", comment), () => {
                  setRejectOpen(false);
                  setComment("");
                })
              }
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
