"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { useT } from "@/i18n/provider";
import { runConsolidation } from "./actions";

export function RunControls({
  periodId,
  canFinal,
  showRun,
}: {
  periodId: string;
  canFinal: boolean;
  showRun: boolean;
}) {
  const { pending, run } = useAction();
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const includeAdj = params.get("adj") === "1";

  function setIncludeAdj(next: boolean) {
    const q = new URLSearchParams(params.toString());
    q.set("period", periodId);
    if (next) q.set("adj", "1");
    else q.delete("adj");
    router.push(`/consolidation?${q.toString()}`);
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      {showRun ? (
      <Button
        disabled={pending || !canFinal}
        onClick={() =>
          run(async () => {
            const res = await runConsolidation(periodId, { includeUnapproved: false });
            if (res.ok && res.data?.warnings.length) {
              toast.message(t("cons.warnCount", { n: res.data.warnings.length }), {
                description: res.data.warnings[0],
              });
            }
            return res;
          })
        }
        title={canFinal ? undefined : t("cons.needReady")}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Play />}
        {t("cons.run")}
      </Button>
      ) : null}
      <label className="ms-1 flex cursor-pointer items-center gap-2 whitespace-nowrap text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={includeAdj}
          onChange={(e) => setIncludeAdj(e.target.checked)}
        />
        <span className="text-muted-foreground">{t("cons.includeAdj")}</span>
      </label>
    </div>
  );
}
