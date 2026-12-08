"use client";

import { useTransition } from "react";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { verifyChain } from "./actions";

export function VerifyChainButton() {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await verifyChain();
          if (!result.ok) return void toast.error(result.error);
          const r = result.data!;
          if (r.valid) toast.success(`Audit trail intact: ${r.checked} records verified.`);
          else toast.error(`Tampering detected at record #${r.brokenAtId}.`);
        })
      }
    >
      <ShieldCheck />
      {pending ? "Verifying..." : "Verify integrity"}
    </Button>
  );
}
