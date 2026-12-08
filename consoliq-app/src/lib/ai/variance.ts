import "server-only";
import Decimal from "decimal.js";
import { extractJson, hasLlm, llmText } from "./client";

export type VarianceRow = {
  accountId: string;
  code: string;
  name: string;
  type: string;
  current: Decimal;
  prior: Decimal;
  change: Decimal;
  pct: number | null;
};

export function buildVariance(
  current: { accountId: string; code: string; name: string; type: string; amount: Decimal }[],
  prior: { accountId: string; code: string; name: string; type: string; amount: Decimal }[],
  limit = 12,
): VarianceRow[] {
  const priorMap = new Map(prior.map((p) => [p.accountId, p]));
  const rows: VarianceRow[] = [];

  for (const c of current) {
    const p = priorMap.get(c.accountId);
    const priorAmt = p?.amount ?? new Decimal(0);
    const change = c.amount.minus(priorAmt);
    if (change.isZero()) continue;
    const pct = priorAmt.isZero() ? null : change.div(priorAmt.abs()).mul(100).toDecimalPlaces(1).toNumber();
    rows.push({
      accountId: c.accountId,
      code: c.code,
      name: c.name,
      type: c.type,
      current: c.amount,
      prior: priorAmt,
      change,
      pct,
    });
  }

  // Accounts that disappeared this period
  for (const p of prior) {
    if (current.some((c) => c.accountId === p.accountId)) continue;
    if (p.amount.isZero()) continue;
    rows.push({
      accountId: p.accountId,
      code: p.code,
      name: p.name,
      type: p.type,
      current: new Decimal(0),
      prior: p.amount,
      change: p.amount.neg(),
      pct: -100,
    });
  }

  return rows
    .sort((a, b) => b.change.abs().cmp(a.change.abs()))
    .slice(0, limit);
}

export type DraftNote = {
  groupAccountId: string | null;
  content: string;
};

function heuristicNotes(rows: VarianceRow[], periodLabel: string, priorLabel: string): DraftNote[] {
  if (!rows.length) {
    return [
      {
        groupAccountId: null,
        content: `No material movements between ${priorLabel} and ${periodLabel} in the consolidated trial balance.`,
      },
    ];
  }

  const lines = rows.slice(0, 5).map((r) => {
    const dir = r.change.isPositive() ? "increased" : "decreased";
    const pct = r.pct === null ? "from nil" : `by ${Math.abs(r.pct)}%`;
    return `${r.code} ${r.name} ${dir} ${pct} (${r.prior.toFixed(0)} → ${r.current.toFixed(0)} SAR).`;
  });

  return [
    {
      groupAccountId: null,
      content: `Variance commentary for ${periodLabel} versus ${priorLabel} (draft — for review):\n\n${lines.join("\n")}\n\nPlease confirm drivers with entity preparers before including in the board pack.`,
    },
    ...rows.slice(0, 3).map((r) => ({
      groupAccountId: r.accountId,
      content: `${r.name} moved from ${r.prior.toFixed(2)} to ${r.current.toFixed(2)} SAR (${r.change.isPositive() ? "+" : ""}${r.change.toFixed(2)}). Confirm whether this is volume, rate, acquisition, or classification.`,
    })),
  ];
}

export async function draftVarianceNotes(
  rows: VarianceRow[],
  periodLabel: string,
  priorLabel: string,
  orgName: string,
): Promise<{ notes: DraftNote[]; engine: "ai" | "heuristic" }> {
  const fallback = heuristicNotes(rows, periodLabel, priorLabel);
  if (!hasLlm()) return { notes: fallback, engine: "heuristic" };

  try {
    const text = await llmText(
      `You are a group financial controller writing concise variance notes for a Saudi multi-entity group reporting under IFRS as endorsed in KSA (SOCPA). Amounts are SAR.
Return ONLY JSON: {"notes":[{"groupCode": string|null, "content": string}]}
- One overall note with groupCode null (4-8 sentences).
- Up to 3 account-specific notes with the account's groupCode.
- Neutral, board-ready tone. Do not invent causes; ask for confirmation where drivers are unknown.
- Never claim the notes are final or audited.`,
      `Group: ${orgName}
Current period: ${periodLabel}
Prior period: ${priorLabel}
Top movements (debit-positive convention):
${rows
  .map(
    (r) =>
      `${r.code} | ${r.name} | ${r.type} | prior ${r.prior.toFixed(2)} | current ${r.current.toFixed(2)} | change ${r.change.toFixed(2)} | pct ${r.pct ?? "n/a"}`,
  )
  .join("\n")}`,
    );

    const parsed = extractJson<{ notes: { groupCode: string | null; content: string }[] }>(text);
    const byCode = new Map(rows.map((r) => [r.code, r.accountId]));
    const notes: DraftNote[] = (parsed.notes ?? [])
      .filter((n) => n.content?.trim())
      .map((n) => ({
        groupAccountId: n.groupCode ? (byCode.get(n.groupCode) ?? null) : null,
        content: n.content.trim(),
      }));
    return { notes: notes.length ? notes : fallback, engine: "ai" };
  } catch {
    return { notes: fallback, engine: "heuristic" };
  }
}
