"use client";

import { Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { runConsolidation } from "./actions";

export function RunControls({
  periodId,
  canFinal,
  hasUploaded,
}: {
  periodId: string;
  canFinal: boolean;
  hasUploaded: boolean;
}) {
  const { pending, run } = useAction();

  return (
    <div className="flex flex-col gap-2">
      <Button
        disabled={pending || !canFinal}
        onClick={() =>
          run(async () => {
            const res = await runConsolidation(periodId, { includeUnapproved: false });
            if (res.ok && res.data?.warnings.length) {
              toast.message(`${res.data.warnings.length} warning(s)`, {
                description: res.data.warnings[0],
              });
            }
            return res;
          })
        }
        title={canFinal ? undefined : "Approve trial balances and fix readiness items first"}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Play />}
        Run consolidation
      </Button>
      <Button
        variant="outline"
        disabled={pending || !hasUploaded}
        onClick={() =>
          run(async () => {
            const res = await runConsolidation(periodId, { includeUnapproved: true });
            if (res.ok && res.data?.warnings.length) {
              toast.message(`${res.data.warnings.length} warning(s)`, {
                description: res.data.warnings[0],
              });
            }
            return res;
          })
        }
      >
        Preview with drafts
      </Button>
      <p className="text-xs text-muted-foreground">
        Preview includes unapproved trial balances. Final run requires every included entity to be approved.
      </p>
    </div>
  );
}
