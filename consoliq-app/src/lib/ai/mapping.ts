import "server-only";
import { extractJson, hasLlm, llmText } from "./client";

export type GroupAccountRef = {
  id: string;
  code: string;
  name: string;
  type: string;
  isIntercompany: boolean;
};

export type EntityAccountRef = {
  id: string;
  code: string;
  name: string;
};

export type MappingSuggestion = {
  entityAccountId: string;
  groupAccountId: string;
  confidence: number; // 0–1
  reason: string;
  source: "heuristic" | "ai";
};

const STOP = new Set([
  "a", "an", "the", "and", "or", "of", "for", "in", "to", "on", "at", "by", "with", "from",
  "account", "accounts", "gl", "code", "bal", "balance",
]);

function tokens(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((t) => t && !STOP.has(t) && t.length > 1);
}

function score(entity: EntityAccountRef, group: GroupAccountRef) {
  const eCode = entity.code.toLowerCase().replace(/[^a-z0-9]/g, "");
  const gCode = group.code.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (eCode === gCode) return { confidence: 0.98, reason: "Exact account code match" };

  const eTok = new Set(tokens(entity.name));
  const gTok = new Set(tokens(`${group.name} ${group.code}`));
  if (!eTok.size || !gTok.size) return { confidence: 0, reason: "" };

  let overlap = 0;
  for (const t of eTok) if (gTok.has(t)) overlap++;
  const jaccard = overlap / new Set([...eTok, ...gTok]).size;

  // Bonus if codes share a numeric prefix (e.g. 1000 vs 1001)
  const eNum = entity.code.match(/\d+/)?.[0] ?? "";
  const gNum = group.code.match(/\d+/)?.[0] ?? "";
  const codeBonus =
    eNum && gNum && (eNum.startsWith(gNum.slice(0, 2)) || gNum.startsWith(eNum.slice(0, 2))) ? 0.15 : 0;

  const confidence = Math.min(0.95, jaccard * 0.9 + codeBonus);
  if (confidence < 0.35) return { confidence: 0, reason: "" };
  return {
    confidence: Number(confidence.toFixed(2)),
    reason: overlap
      ? `Name overlap: ${[...eTok].filter((t) => gTok.has(t)).slice(0, 4).join(", ")}`
      : "Similar account code pattern",
  };
}

export function heuristicSuggestions(
  unmapped: EntityAccountRef[],
  chart: GroupAccountRef[],
): MappingSuggestion[] {
  const out: MappingSuggestion[] = [];
  for (const e of unmapped) {
    let best: { group: GroupAccountRef; confidence: number; reason: string } | null = null;
    for (const g of chart) {
      const s = score(e, g);
      if (s.confidence > 0 && (!best || s.confidence > best.confidence)) {
        best = { group: g, confidence: s.confidence, reason: s.reason };
      }
    }
    if (best && best.confidence >= 0.45) {
      out.push({
        entityAccountId: e.id,
        groupAccountId: best.group.id,
        confidence: best.confidence,
        reason: best.reason,
        source: "heuristic",
      });
    }
  }
  return out;
}

export async function suggestMappings(
  unmapped: EntityAccountRef[],
  chart: GroupAccountRef[],
): Promise<{ suggestions: MappingSuggestion[]; engine: "ai" | "heuristic" }> {
  const base = heuristicSuggestions(unmapped, chart);
  if (!hasLlm() || unmapped.length === 0) return { suggestions: base, engine: "heuristic" };

  try {
    const stillNeed = unmapped.filter((u) => !base.some((b) => b.entityAccountId === u.id && b.confidence >= 0.85));
    if (!stillNeed.length) return { suggestions: base, engine: "heuristic" };

    const text = await llmText(
      `You map entity general-ledger accounts onto a group's IFRS chart of accounts for Saudi financial consolidation.
Return ONLY JSON: {"mappings":[{"entityCode":"...","groupCode":"...","confidence":0.0,"reason":"..."}]}
confidence is 0-1. Skip accounts you cannot map confidently (below 0.5). Prefer exact meaning over similar codes.
Intercompany entity accounts should map to intercompany group accounts when possible.`,
      `Group chart:
${chart.map((g) => `${g.code} | ${g.name} | ${g.type}${g.isIntercompany ? " | IC" : ""}`).join("\n")}

Unmapped entity accounts:
${stillNeed.map((e) => `${e.code} | ${e.name}`).join("\n")}`,
    );

    const parsed = extractJson<{ mappings: { entityCode: string; groupCode: string; confidence: number; reason: string }[] }>(text);
    const byEntityCode = new Map(unmapped.map((e) => [e.code, e]));
    const byGroupCode = new Map(chart.map((g) => [g.code, g]));
    const ai: MappingSuggestion[] = [];

    for (const m of parsed.mappings ?? []) {
      const e = byEntityCode.get(m.entityCode);
      const g = byGroupCode.get(m.groupCode);
      if (!e || !g || !(m.confidence >= 0.5)) continue;
      ai.push({
        entityAccountId: e.id,
        groupAccountId: g.id,
        confidence: Math.min(1, Math.max(0, Number(m.confidence) || 0)),
        reason: m.reason || "AI suggestion",
        source: "ai",
      });
    }

    // Prefer AI when present; keep strong heuristics for the rest.
    const merged = new Map<string, MappingSuggestion>();
    for (const s of base) merged.set(s.entityAccountId, s);
    for (const s of ai) {
      const prev = merged.get(s.entityAccountId);
      if (!prev || s.confidence >= prev.confidence) merged.set(s.entityAccountId, s);
    }
    return { suggestions: [...merged.values()], engine: "ai" };
  } catch {
    return { suggestions: base, engine: "heuristic" };
  }
}
