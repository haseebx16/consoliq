/** Shared local→group account match scoring (safe for client + server). */

export type MatchAccount = { id: string; code: string; name: string; type?: string };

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

export function matchScore(local: { code: string; name: string }, group: { code: string; name: string }) {
  const eCode = local.code.toLowerCase().replace(/[^a-z0-9]/g, "");
  const gCode = group.code.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (eCode && eCode === gCode) return { confidence: 0.98, reason: "Exact account code match" };

  const eTok = new Set(tokens(local.name));
  const gTok = new Set(tokens(`${group.name} ${group.code}`));
  if (!eTok.size || !gTok.size) return { confidence: 0, reason: "" };

  let overlap = 0;
  for (const t of eTok) if (gTok.has(t)) overlap++;
  const jaccard = overlap / new Set([...eTok, ...gTok]).size;

  const eNum = local.code.match(/\d+/)?.[0] ?? "";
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

export function bestMatches(
  local: { code: string; name: string },
  chart: MatchAccount[],
  limit = 5,
): { account: MatchAccount; confidence: number; reason: string; pct: number }[] {
  return chart
    .map((account) => {
      const s = matchScore(local, account);
      return { account, confidence: s.confidence, reason: s.reason, pct: Math.round(s.confidence * 100) };
    })
    .filter((m) => m.confidence > 0)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, limit);
}
