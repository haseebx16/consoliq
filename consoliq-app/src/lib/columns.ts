const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Finds the header that best matches one of the aliases. Exact matches beat partial ones. */
export function guessColumn(headers: string[], aliases: string[], taken: Set<number> = new Set()): number | null {
  const normalized = headers.map(norm);
  const keys = aliases.map(norm);
  for (const key of keys) {
    const i = normalized.findIndex((h, idx) => !taken.has(idx) && h === key);
    if (i >= 0) return i;
  }
  for (const key of keys) {
    const i = normalized.findIndex((h, idx) => !taken.has(idx) && h.includes(key));
    if (i >= 0) return i;
  }
  return null;
}

export const TB_COLUMNS = {
  code: { label: "Account code", required: true, aliases: ["account code", "acc code", "gl code", "code", "account no", "account number", "account"] },
  name: { label: "Account name", required: true, aliases: ["account name", "description", "account description", "name", "title"] },
  debit: { label: "Debit", required: false, aliases: ["debit", "dr", "debit balance", "closing debit"] },
  credit: { label: "Credit", required: false, aliases: ["credit", "cr", "credit balance", "closing credit"] },
  balance: { label: "Net balance (Dr +, Cr −)", required: false, aliases: ["balance", "net balance", "closing balance", "amount", "net"] },
  partner: { label: "Intercompany partner (entity code)", required: false, aliases: ["partner", "counterparty", "intercompany", "ic partner", "trading partner", "partner entity"] },
} as const;

export type TbColumnKey = keyof typeof TB_COLUMNS;

export function guessTbMapping(headers: string[]): Record<TbColumnKey, number | null> {
  const taken = new Set<number>();
  const result = {} as Record<TbColumnKey, number | null>;
  // Specific columns first so "account code" isn't swallowed by "account name" and vice versa.
  const order: TbColumnKey[] = ["debit", "credit", "partner", "name", "code", "balance"];
  for (const key of order) {
    const idx = guessColumn(headers, [...TB_COLUMNS[key].aliases], taken);
    result[key] = idx;
    if (idx !== null) taken.add(idx);
  }
  if (result.debit !== null && result.credit !== null) result.balance = null;
  return result;
}
