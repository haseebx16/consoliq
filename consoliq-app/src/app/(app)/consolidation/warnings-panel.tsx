"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function WarningsPanel({
  warnings,
  showLabel,
}: {
  warnings: string[];
  /** e.g. "Show 10 Warnings" */
  showLabel: string;
}) {
  const [open, setOpen] = useState(false);
  if (!warnings.length) return null;

  return (
    <Card className="mb-6 gap-0 overflow-hidden border-amber-200 bg-amber-50/50 py-0 dark:border-amber-900 dark:bg-amber-950/30">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-4 py-3 text-start text-sm font-medium text-amber-900 dark:text-amber-100"
        aria-expanded={open}
      >
        <AlertTriangle className="size-4 shrink-0" />
        <span className="flex-1">{showLabel}</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <CardContent className="border-t border-amber-200/80 px-4 pb-4 pt-3 dark:border-amber-900/80">
          <ul className="list-inside list-disc space-y-1 text-sm text-amber-900 dark:text-amber-100">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
