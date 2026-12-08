"use client";

import { useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { applyAiMappings, suggestAiMappings, type AiMapSuggestion } from "../actions";

export function AiMapButton({ tbId, disabled }: { tbId: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [suggestions, setSuggestions] = useState<AiMapSuggestion[]>([]);
  const [engine, setEngine] = useState<string>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  function load() {
    startTransition(async () => {
      const res = await suggestAiMappings(tbId);
      if (!res.ok) return void toast.error(res.error);
      setSuggestions(res.data!.suggestions);
      setEngine(res.data!.engine);
      setSelected(new Set(res.data!.suggestions.filter((s) => s.confidence >= 0.7).map((s) => s.entityAccountId)));
      setOpen(true);
    });
  }

  function apply() {
    const mappings = suggestions
      .filter((s) => selected.has(s.entityAccountId))
      .map((s) => ({ entityAccountId: s.entityAccountId, groupAccountId: s.groupAccountId }));
    startTransition(async () => {
      const res = await applyAiMappings(tbId, mappings);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message ?? `Applied ${res.data} mappings`);
      setOpen(false);
    });
  }

  return (
    <>
      <Button variant="outline" disabled={disabled || pending} onClick={load}>
        <Sparkles />
        {pending && !open ? "Suggesting..." : "AI suggest mappings"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Review mapping suggestions</DialogTitle>
            <DialogDescription>
              {engine === "ai"
                ? "Suggestions from the language model, with heuristic fallbacks. Nothing is applied until you confirm."
                : "Heuristic suggestions (set OPENAI_API_KEY for LLM-assisted mapping). Confirm before applying."}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {suggestions.map((s) => {
              const checked = selected.has(s.entityAccountId);
              return (
                <label
                  key={s.entityAccountId}
                  className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${checked ? "border-primary/40 bg-secondary/40" : ""}`}
                >
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-primary"
                    checked={checked}
                    onChange={(e) => {
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(s.entityAccountId);
                        else next.delete(s.entityAccountId);
                        return next;
                      });
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{s.entityCode}</span>
                      <span className="font-medium">{s.entityName}</span>
                      <span className="text-muted-foreground">→</span>
                      <span className="font-mono text-xs text-muted-foreground">{s.groupCode}</span>
                      <span>{s.groupName}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{s.reason}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge variant={s.confidence >= 0.8 ? "default" : "secondary"}>
                      {Math.round(s.confidence * 100)}%
                    </Badge>
                    <Badge variant="outline">{s.source === "ai" ? "AI" : "Match"}</Badge>
                  </div>
                </label>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending || selected.size === 0} onClick={apply}>
              {pending ? "Applying..." : `Apply ${selected.size} selected`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
