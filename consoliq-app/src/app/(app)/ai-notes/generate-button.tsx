"use client";

import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { generateVarianceNotes } from "./actions";

export function GenerateButton({ periodId }: { periodId: string }) {
  const { pending, run } = useAction();

  return (
    <Button
      className="w-full"
      disabled={pending}
      onClick={() =>
        run(async () => {
          const res = await generateVarianceNotes(periodId);
          if (res.ok && res.data) {
            toast.message(`Drafted with ${res.data.engine === "ai" ? "LLM" : "heuristics"}`, {
              description: `${res.data.count} note(s) ready for review`,
            });
          }
          return res;
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Sparkles />}
      {pending ? "Drafting..." : "Draft variance notes"}
    </Button>
  );
}
