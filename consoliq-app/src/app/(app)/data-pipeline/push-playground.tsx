"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

function sampleBody(entityCode: string, period: string) {
  return JSON.stringify(
    {
      entityCode,
      period,
      lines: [
        { code: "1000", name: "Cash", debit: 1000, credit: 0 },
        { code: "2000", name: "Payables", debit: 0, credit: 400 },
        { code: "3000", name: "Equity", debit: 0, credit: 600 },
      ],
    },
    null,
    2,
  );
}

export function PushPlayground({
  entityCode,
  periodYm,
  canSend,
}: {
  entityCode: string;
  periodYm: string;
  canSend: boolean;
}) {
  const router = useRouter();
  const initial = useMemo(() => sampleBody(entityCode || "HOLD", periodYm), [entityCode, periodYm]);
  const [body, setBody] = useState(initial);
  const [token, setToken] = useState("");
  const [response, setResponse] = useState<string>("Send a request to see the live response here.");
  const [pending, start] = useTransition();

  function reset() {
    setBody(sampleBody(entityCode || "HOLD", periodYm));
    setResponse("Send a request to see the live response here.");
  }

  function send() {
    if (!canSend) {
      toast.error("Your role cannot upload trial balances.");
      return;
    }
    start(async () => {
      try {
        JSON.parse(body);
      } catch {
        toast.error("Body is not valid JSON.");
        return;
      }
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
      try {
        const res = await fetch("/api/v1/trial-balances", {
          method: "POST",
          headers,
          body,
        });
        const text = await res.text();
        let pretty = text;
        try {
          pretty = JSON.stringify(JSON.parse(text), null, 2);
        } catch {
          /* keep raw */
        }
        setResponse(`${res.status} ${res.statusText}\n\n${pretty}`);
        if (res.ok) {
          toast.success("Trial balance ingested via API");
          router.refresh();
        } else {
          toast.error("Ingest failed — see response");
        }
      } catch (err) {
        setResponse(err instanceof Error ? err.message : "Network error");
        toast.error("Request failed");
      }
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <div>
          <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">Endpoint</Label>
          <code className="block rounded-lg border bg-muted/40 px-3 py-2 font-mono text-xs">
            POST /api/v1/trial-balances
          </code>
        </div>
        <div>
          <Label htmlFor="push-token" className="mb-1.5 block text-xs font-medium text-muted-foreground">
            Bearer token (optional — your session works if you can upload TBs)
          </Label>
          <input
            id="push-token"
            type="password"
            autoComplete="off"
            placeholder="cq_…"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="h-9 w-full rounded-lg border bg-background px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div>
          <Label htmlFor="push-body" className="mb-1.5 block text-xs font-medium text-muted-foreground">
            Request body
          </Label>
          <textarea
            id="push-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            spellCheck={false}
            className="min-h-56 w-full resize-y rounded-lg border bg-background p-3 font-mono text-xs leading-relaxed outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={send} disabled={pending || !canSend}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Send request
          </Button>
          <Button type="button" variant="outline" onClick={reset} disabled={pending}>
            <RotateCcw className="size-4" />
            Reset sample
          </Button>
        </div>
        {!canSend && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            You need the trial-balance upload permission (or a token with <code>tb.write</code>) to send.
          </p>
        )}
      </div>
      <div>
        <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">Response</Label>
        <pre className="min-h-72 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
          {response}
        </pre>
      </div>
    </div>
  );
}
