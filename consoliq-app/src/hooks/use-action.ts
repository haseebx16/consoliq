"use client";

import { useTransition } from "react";
import { toast } from "sonner";

type Result<T = unknown> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

/** Runs a server action, shows a toast with the outcome and calls onSuccess when it worked. */
export function useAction() {
  const [pending, startTransition] = useTransition();

  function run<T>(fn: () => Promise<Result<T>>, onSuccess?: (data?: T) => void) {
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        if (result.message) toast.success(result.message);
        onSuccess?.(result.data);
      } else {
        toast.error(result.error);
      }
    });
  }

  return { pending, run };
}
