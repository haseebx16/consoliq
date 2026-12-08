"use client";

import { useState } from "react";
import { Copy, KeyRound, Plus } from "lucide-react";
import { toast } from "sonner";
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
import { useAction } from "@/hooks/use-action";
import { createApiToken, revokeApiToken } from "./actions";

export function CreateTokenDialog() {
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const { pending, run } = useAction();

  return (
    <>
      <Button onClick={() => { setSecret(null); setOpen(true); }}>
        <Plus />
        New API token
      </Button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setSecret(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{secret ? "Copy your token" : "Create API token"}</DialogTitle>
            <DialogDescription>
              {secret
                ? "This is the only time the full token is shown."
                : "Tokens authenticate Power BI pulls and TB intake."}
            </DialogDescription>
          </DialogHeader>

          {secret ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3 font-mono text-xs break-all">
                <KeyRound className="size-4 shrink-0" />
                {secret}
              </div>
              <Button
                type="button"
                className="w-full"
                onClick={async () => {
                  await navigator.clipboard.writeText(secret);
                  toast.success("Copied to clipboard");
                }}
              >
                <Copy />
                Copy token
              </Button>
              <Button type="button" variant="outline" className="w-full" onClick={() => setOpen(false)}>
                Done
              </Button>
            </div>
          ) : (
            <form
              className="grid gap-4"
              action={(fd) =>
                run(() => createApiToken(fd), (data) => {
                  if (data?.token) setSecret(data.token);
                })
              }
            >
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" placeholder="Power BI production" required />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="reportsRead" defaultChecked className="size-4" />
                reports.read — GET /api/v1/reports
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="tbWrite" className="size-4" />
                tb.write — POST /api/v1/trial-balances
              </label>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={pending}>
                  Create
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function RevokeTokenButton({ tokenId }: { tokenId: string }) {
  const { pending, run } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => {
        if (confirm("Revoke this token? Integrations using it will stop working.")) {
          run(() => revokeApiToken(tokenId));
        }
      }}
    >
      Revoke
    </Button>
  );
}
