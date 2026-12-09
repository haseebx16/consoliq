import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Sparkles } from "lucide-react";
import { db } from "@/db";
import { aiNotes, groupAccounts, user } from "@/db/schema";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { hasLlm } from "@/lib/ai/client";
import { periodLabel } from "@/lib/format";
import { can, canBypassSoD } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";
import { GenerateButton } from "./generate-button";
import { NoteCard } from "./note-card";

export default async function AiNotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { period: requested } = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);
  const llm = hasLlm();

  const header = (
    <PageHeader
      eyebrow="Close"
      title="AI variance notes"
      description="Draft commentary on what moved versus the prior period. People approve every note — AI never publishes on its own."
      actions={
        selected && (
          <PeriodPicker
            periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
            selectedId={selected.id}
          />
        )
      }
    />
  );
  if (!selected) {
    return (
      <>
        {header}
        <NoPeriod />
      </>
    );
  }

  const creator = alias(user, "creator");
  const reviewer = alias(user, "reviewer");
  const notes = await db
    .select({
      id: aiNotes.id,
      content: aiNotes.content,
      status: aiNotes.status,
      groupAccountId: aiNotes.groupAccountId,
      accountCode: groupAccounts.code,
      accountName: groupAccounts.name,
      createdAt: aiNotes.createdAt,
      createdBy: aiNotes.createdBy,
      creatorName: creator.name,
      reviewerName: reviewer.name,
      reviewedAt: aiNotes.reviewedAt,
    })
    .from(aiNotes)
    .leftJoin(groupAccounts, eq(groupAccounts.id, aiNotes.groupAccountId))
    .leftJoin(creator, eq(creator.id, aiNotes.createdBy))
    .leftJoin(reviewer, eq(reviewer.id, aiNotes.reviewedBy))
    .where(and(eq(aiNotes.orgId, current.orgId), eq(aiNotes.periodId, selected.id)))
    .orderBy(desc(aiNotes.createdAt));

  return (
    <>
      {header}

      <div className="mb-6 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-lg">How it works</CardTitle>
            <CardDescription>
              Compares the latest consolidation for {periodLabel(selected)} with the prior month. Needs both periods
              consolidated.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>1. Draft notes (overall + top account movers).</p>
            <p>2. Edit the wording if needed, then submit.</p>
            <p>3. A different user approves — segregation of duties applies.</p>
            <div className="pt-2">
              <Badge variant={llm ? "default" : "secondary"}>
                {llm ? "LLM connected (OPENAI_API_KEY)" : "Heuristic drafts (add OPENAI_API_KEY for LLM)"}
              </Badge>
            </div>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg">Generate</CardTitle>
            <CardDescription>
              {selected.status === "locked" ? "Period locked." : "Replaces existing drafts for this period."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {can(current.role, "ai.generate") && selected.status === "open" ? (
              <GenerateButton periodId={selected.id} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {selected.status === "locked"
                  ? "Unlock the period to generate notes."
                  : "Your role cannot generate AI notes."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {notes.length === 0 ? (
        <Card className="items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
            <Sparkles className="size-6" />
          </div>
          <p className="font-medium">No notes for this period</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Generate drafts after consolidating this period and the prior month.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {notes.map((n) => (
            <NoteCard
              key={n.id}
              note={{
                id: n.id,
                content: n.content,
                status: n.status,
                accountLabel: n.accountCode ? `${n.accountCode} · ${n.accountName}` : "Overall commentary",
                creatorName: n.creatorName ?? "—",
                createdAt: n.createdAt.toISOString(),
                reviewerName: n.reviewerName,
                reviewedAt: n.reviewedAt?.toISOString() ?? null,
                isCreator: n.createdBy === current.id && !canBypassSoD(current.role),
              }}
              periodOpen={selected.status === "open"}
              canEdit={can(current.role, "ai.generate")}
              canReview={can(current.role, "ai.review")}
            />
          ))}
        </div>
      )}
    </>
  );
}
