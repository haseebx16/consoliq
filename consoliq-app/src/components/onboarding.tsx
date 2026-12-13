"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Coins,
  GitMerge,
  ListChecks,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { OnboardingState, OnboardingStepId } from "@/lib/onboarding";

const ICONS: Record<OnboardingStepId, LucideIcon> = {
  entities: Building2,
  accounts: BookOpen,
  pipeline: Workflow,
  mapping: ListChecks,
  review: ClipboardCheck,
  fx: Coins,
  consolidate: GitMerge,
};

const DISMISS_KEY = "consoliq-onboarding-dismissed";

export function Onboarding({ state }: { state: OnboardingState }) {
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);

  if (state.mode === "done" && dismissed) return null;

  if (state.mode === "full") {
    return <FullOnboarding state={state} />;
  }

  if (state.mode === "done" && !dismissed) {
    return (
      <CornerShell
        title="Setup complete"
        subtitle="Your group is ready for the close."
        progress={1}
        onDismiss={() => {
          try {
            localStorage.setItem(DISMISS_KEY, "1");
          } catch {
            /* ignore */
          }
          setDismissed(true);
        }}
      >
        <p className="text-sm text-muted-foreground">You can reopen guidance anytime from the empty states on each page.</p>
      </CornerShell>
    );
  }

  return (
    <CornerShell
      title="Getting started"
      subtitle={`${state.doneCount} of ${state.totalCount} steps`}
      progress={state.totalCount ? state.doneCount / state.totalCount : 0}
      expanded={expanded}
      onToggle={() => setExpanded((v) => !v)}
    >
      <StepList state={state} compact />
    </CornerShell>
  );
}

function FullOnboarding({ state }: { state: OnboardingState }) {
  return (
    <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-card via-card to-primary/5">
      <CardContent className="space-y-8 p-8 sm:p-10">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">Welcome to ConsoliQ</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">Let&apos;s set up your first close</h2>
          <p className="mt-3 text-muted-foreground">
            Follow these steps in order. Start with your group structure — once an entity exists, this guide moves to the
            corner so the dashboard stays free.
          </p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${state.totalCount ? (state.doneCount / state.totalCount) * 100 : 0}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {state.doneCount} of {state.totalCount} required steps
          </p>
        </div>
        <StepList state={state} />
      </CardContent>
    </Card>
  );
}

function CornerShell({
  title,
  subtitle,
  progress,
  children,
  expanded = true,
  onToggle,
  onDismiss,
}: {
  title: string;
  subtitle: string;
  progress: number;
  children: React.ReactNode;
  expanded?: boolean;
  onToggle?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <div className="fixed end-4 bottom-4 z-40 w-[min(100%-2rem,22rem)]">
      <Card className="border-primary/25 shadow-lg shadow-primary/10">
        <CardContent className="p-0">
          <div className="flex items-start gap-3 border-b px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold tracking-tight">{title}</p>
              <p className="text-xs text-muted-foreground">{subtitle}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-secondary transition-all" style={{ width: `${progress * 100}%` }} />
              </div>
            </div>
            <div className="flex shrink-0 gap-1">
              {onToggle && (
                <Button type="button" variant="ghost" size="icon-sm" onClick={onToggle} aria-label={expanded ? "Collapse" : "Expand"}>
                  {expanded ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
                </Button>
              )}
              {onDismiss && (
                <Button type="button" variant="ghost" size="icon-sm" onClick={onDismiss} aria-label="Dismiss">
                  <X className="size-4" />
                </Button>
              )}
            </div>
          </div>
          {expanded && <div className="max-h-[min(60vh,28rem)] space-y-1 overflow-y-auto p-3">{children}</div>}
        </CardContent>
      </Card>
    </div>
  );
}

function StepList({ state, compact = false }: { state: OnboardingState; compact?: boolean }) {
  return (
    <ol className={cn("space-y-2", !compact && "space-y-3")}>
      {state.steps.map((step, index) => {
        const Icon = ICONS[step.id];
        const isNext = state.next?.id === step.id;
        const pipelineDone = state.steps.find((s) => s.id === "pipeline")?.done;
        const disabledOptional =
          step.optional &&
          !step.done &&
          (step.id === "mapping" || step.id === "review") &&
          !pipelineDone;

        return (
          <li
            key={step.id}
            className={cn(
              "rounded-xl border p-3 transition-colors",
              step.done && "border-primary/20 bg-primary/5",
              isNext && !step.done && "border-secondary/50 bg-secondary/10",
              !step.done && !isNext && "bg-card",
              disabledOptional && "opacity-60",
            )}
          >
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg",
                  step.done
                    ? "bg-primary text-primary-foreground"
                    : isNext
                      ? "bg-secondary text-secondary-foreground"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {step.done ? <Check className="size-4" /> : <Icon className="size-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">
                    {!compact && <span className="me-1.5 text-muted-foreground">{index + 1}.</span>}
                    {step.title}
                  </p>
                  {step.optional && (
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground uppercase">
                      If needed
                    </span>
                  )}
                </div>
                {!compact && <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>}
                {!step.done && (
                  <div className="mt-2.5">
                    <Link
                      href={step.href}
                      className={cn(buttonVariants({ size: "sm", variant: isNext ? "default" : "outline" }))}
                    >
                      {isNext ? "Continue" : "Open"}
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
