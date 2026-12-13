import Decimal from "decimal.js";

/*
 * Pure consolidation engine. No I/O: the loader builds the input, the caller persists the output.
 * Sign convention everywhere: amount = debit − credit (debits positive, credits negative).
 * Summing every output line's `amount` per group account gives the consolidated trial balance,
 * and summing all output lines gives zero.
 */

export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
export type RateType = "closing" | "average" | "historical";
export type SystemTag =
  | "investment_in_subsidiaries"
  | "share_capital"
  | "retained_earnings"
  | "translation_reserve"
  | "nci_equity"
  | "nci_profit"
  | "goodwill"
  | "ic_difference";

export type Stage =
  | "translated"
  | "translation_difference"
  | "intercompany_elimination"
  | "investment_elimination"
  | "minority_interest"
  | "adjustment";

export type EngineEntity = {
  id: string;
  code: string;
  parentId: string | null;
  functionalCurrency: string;
  method: "full" | "proportional" | "equity";
  /** Direct ownership by the parent, 0–100 */
  ownershipPct: Decimal;
  /** Group's effective ownership through the chain, 0–100 */
  effectivePct: Decimal;
  acquisitionEquity: Decimal | null;
};

export type EngineAccount = {
  id: string;
  code: string;
  type: AccountType;
  rateType: RateType;
  systemTag: SystemTag | null;
};

export type EngineLine = {
  id: string;
  entityId: string;
  accountId: string;
  /** Local currency, debit positive */
  amount: Decimal;
  partnerId: string | null;
};

export type EngineRate = { currency: string; closing: Decimal; average: Decimal; historical: Decimal };

export type EngineJournalLine = {
  id: string;
  journalNumber: number;
  entityId: string | null;
  accountId: string;
  amount: Decimal;
  memo: string | null;
};

export type EngineInput = {
  presentationCurrency: string;
  entities: EngineEntity[];
  accounts: EngineAccount[];
  /** Entities with a trial balance in scope for this run */
  entitiesWithData: Set<string>;
  lines: EngineLine[];
  rates: EngineRate[];
  journalLines: EngineJournalLine[];
};

export type OutputLine = {
  accountId: string;
  entityId: string | null;
  stage: Stage;
  localAmount: Decimal | null;
  rate: Decimal | null;
  amount: Decimal;
  sourceType: "tb_line" | "journal_line" | "entity" | "pair" | null;
  sourceId: string | null;
  note: string;
};

export type IcPair = {
  key: string;
  entityA: string;
  entityB: string;
  kind: "balance_sheet" | "profit_and_loss";
  sideA: Decimal;
  sideB: Decimal;
  difference: Decimal;
  lines: { lineId: string; entityId: string; partnerId: string; accountId: string; amount: Decimal }[];
};

export type EngineResult = {
  lines: OutputLine[];
  icPairs: IcPair[];
  warnings: string[];
  /** Fatal problems: the run must not be saved */
  errors: string[];
  includedEntityIds: string[];
};

const r2 = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const ZERO = new Decimal(0);
const IC_TOLERANCE = new Decimal("0.01");

export const REQUIRED_TAGS: SystemTag[] = [
  "investment_in_subsidiaries",
  "share_capital",
  "retained_earnings",
  "translation_reserve",
  "nci_equity",
  "nci_profit",
  "goodwill",
  "ic_difference",
];

export function consolidate(input: EngineInput): EngineResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const out: OutputLine[] = [];

  const accountById = new Map(input.accounts.map((a) => [a.id, a]));
  const entityById = new Map(input.entities.map((e) => [e.id, e]));
  const code = (id: string | null) => (id ? (entityById.get(id)?.code ?? "?") : "group");

  const tagged = new Map<SystemTag, EngineAccount>();
  for (const a of input.accounts) if (a.systemTag) tagged.set(a.systemTag, a);
  const missingTags = REQUIRED_TAGS.filter((t) => !tagged.has(t));
  if (missingTags.length) {
    errors.push(`Assign these system roles in the chart of accounts: ${missingTags.join(", ").replaceAll("_", " ")}.`);
    return { lines: [], icPairs: [], warnings, errors, includedEntityIds: [] };
  }
  const tag = (t: SystemTag) => tagged.get(t)!.id;

  /* ---------- Scope ---------- */
  const included = new Set<string>();
  for (const e of input.entities) {
    if (e.method !== "full") {
      warnings.push(`${e.code} uses the ${e.method} method, which is not consolidated yet. Excluded.`);
      continue;
    }
    if (!input.entitiesWithData.has(e.id)) {
      warnings.push(`${e.code} has no trial balance in scope for this period. Excluded.`);
      continue;
    }
    included.add(e.id);
  }
  // A subsidiary whose parent is excluded cannot be consolidated through that parent.
  for (const e of input.entities) {
    if (!included.has(e.id) || !e.parentId) continue;
    let p: string | null = e.parentId;
    while (p) {
      if (!included.has(p)) {
        included.delete(e.id);
        warnings.push(`${e.code} is excluded because its parent ${code(p)} is not consolidated.`);
        break;
      }
      p = entityById.get(p)?.parentId ?? null;
    }
  }

  const lines = input.lines.filter((l) => included.has(l.entityId));
  for (const l of lines) {
    if (!accountById.has(l.accountId)) errors.push(`A line in ${code(l.entityId)} is mapped to an unknown account.`);
  }

  /* ---------- 1. Translation ---------- */
  const rateByCcy = new Map(input.rates.map((r) => [r.currency, r]));
  for (const id of included) {
    const e = entityById.get(id)!;
    if (e.functionalCurrency !== input.presentationCurrency && !rateByCcy.has(e.functionalCurrency)) {
      errors.push(`FX rates for ${e.functionalCurrency} are missing (needed by ${e.code}).`);
    }
  }
  if (errors.length) return { lines: [], icPairs: [], warnings, errors, includedEntityIds: [...included] };

  const translated = new Map<string, Decimal>(); // tb line id -> presentation currency
  const entityTotal = new Map<string, Decimal>();
  for (const l of lines) {
    const e = entityById.get(l.entityId)!;
    const acc = accountById.get(l.accountId)!;
    const rate =
      e.functionalCurrency === input.presentationCurrency
        ? new Decimal(1)
        : rateByCcy.get(e.functionalCurrency)![acc.rateType];
    const amount = r2(l.amount.mul(rate));
    translated.set(l.id, amount);
    entityTotal.set(l.entityId, (entityTotal.get(l.entityId) ?? ZERO).plus(amount));
    out.push({
      accountId: l.accountId,
      entityId: l.entityId,
      stage: "translated",
      localAmount: l.amount,
      rate,
      amount,
      sourceType: "tb_line",
      sourceId: l.id,
      note:
        e.functionalCurrency === input.presentationCurrency
          ? "Entity balance"
          : `${e.functionalCurrency} at ${acc.rateType} rate ${rate.toString()}`,
    });
  }

  const ctaByEntity = new Map<string, Decimal>();
  for (const [entityId, total] of entityTotal) {
    if (total.isZero()) continue;
    const e = entityById.get(entityId)!;
    if (e.functionalCurrency === input.presentationCurrency) {
      warnings.push(`${e.code}'s trial balance is out of balance by ${total.toFixed(2)}.`);
    }
    const amount = total.neg();
    ctaByEntity.set(entityId, amount);
    out.push({
      accountId: tag("translation_reserve"),
      entityId,
      stage: "translation_difference",
      localAmount: null,
      rate: null,
      amount,
      sourceType: "entity",
      sourceId: entityId,
      note: `Translation difference on ${e.code} to other comprehensive income`,
    });
  }

  /* ---------- 2. Intercompany matching & elimination ---------- */
  const investmentAccount = tag("investment_in_subsidiaries");
  const pairs = new Map<string, IcPair>();
  for (const l of lines) {
    if (!l.partnerId || l.accountId === investmentAccount) continue;
    if (!included.has(l.partnerId)) {
      warnings.push(
        `${code(l.entityId)} has an intercompany balance with ${code(l.partnerId)}, which is not consolidated. Not eliminated.`,
      );
      continue;
    }
    const acc = accountById.get(l.accountId)!;
    const kind = acc.type === "revenue" || acc.type === "expense" ? "profit_and_loss" : "balance_sheet";
    const [a, b] = [l.entityId, l.partnerId].sort((x, y) => code(x).localeCompare(code(y)));
    const key = `${a}|${b}|${kind}`;
    const pair = pairs.get(key) ?? {
      key,
      entityA: a,
      entityB: b,
      kind,
      sideA: ZERO,
      sideB: ZERO,
      difference: ZERO,
      lines: [],
    };
    const amount = translated.get(l.id)!;
    if (l.entityId === a) pair.sideA = pair.sideA.plus(amount);
    else pair.sideB = pair.sideB.plus(amount);
    pair.lines.push({ lineId: l.id, entityId: l.entityId, partnerId: l.partnerId, accountId: l.accountId, amount });
    pairs.set(key, pair);
  }

  for (const pair of pairs.values()) {
    pair.difference = pair.sideA.plus(pair.sideB);
    for (const pl of pair.lines) {
      out.push({
        accountId: pl.accountId,
        entityId: pl.entityId,
        stage: "intercompany_elimination",
        localAmount: null,
        rate: null,
        amount: pl.amount.neg(),
        sourceType: "tb_line",
        sourceId: pl.lineId,
        note: `Eliminate intercompany balance with ${code(pl.partnerId)}`,
      });
    }
    if (!pair.difference.isZero()) {
      out.push({
        accountId: tag("ic_difference"),
        entityId: null,
        stage: "intercompany_elimination",
        localAmount: null,
        rate: null,
        amount: pair.difference,
        sourceType: "pair",
        sourceId: null,
        note: `Unmatched ${pair.kind === "profit_and_loss" ? "P&L" : "balance"} difference ${code(pair.entityA)} ↔ ${code(pair.entityB)}`,
      });
      if (pair.difference.abs().gt(IC_TOLERANCE)) {
        warnings.push(
          `Intercompany break ${code(pair.entityA)} ↔ ${code(pair.entityB)} (${pair.kind === "profit_and_loss" ? "P&L" : "balance sheet"}): ${pair.difference.toFixed(2)} posted to suspense.`,
        );
      }
    }
  }

  /* ---------- 3. Investment elimination, goodwill and NCI ---------- */
  const sumFor = (entityId: string, pred: (l: EngineLine, a: EngineAccount) => boolean) =>
    lines
      .filter((l) => l.entityId === entityId && pred(l, accountById.get(l.accountId)!))
      .reduce((s, l) => s.plus(translated.get(l.id)!), ZERO);

  const childrenOf = (id: string) => input.entities.filter((e) => e.parentId === id && included.has(e.id));

  for (const sub of input.entities) {
    if (!included.has(sub.id) || !sub.parentId) continue;
    const parentId = sub.parentId;
    const d = sub.ownershipPct.div(100);
    const nci = new Decimal(1).minus(sub.effectivePct.div(100));

    // Investment cost carried by the parent, tagged with this subsidiary as partner.
    let cost = sumFor(parentId, (l) => l.accountId === investmentAccount && l.partnerId === sub.id);
    if (cost.isZero()) {
      const untagged = sumFor(parentId, (l) => l.accountId === investmentAccount && !l.partnerId);
      if (!untagged.isZero() && childrenOf(parentId).length === 1) cost = untagged;
      else if (!untagged.isZero()) {
        warnings.push(
          `${code(parentId)}'s investment balance has no partner entity, so it cannot be allocated to ${sub.code}. Tag investment lines with the subsidiary's code.`,
        );
      }
    }
    if (cost.isZero()) warnings.push(`No investment found in ${code(parentId)} for ${sub.code}. Goodwill may be overstated as negative.`);

    const shareCapital = sumFor(sub.id, (_, a) => a.id === tag("share_capital")).neg();
    const acquisition = sub.acquisitionEquity ?? shareCapital;
    if (!sub.acquisitionEquity) {
      warnings.push(`${sub.code} has no net assets at acquisition set. Using share capital (${shareCapital.toFixed(2)}).`);
    }

    const goodwill = r2(cost.minus(acquisition.mul(d)));
    const nciAtAcquisition = r2(acquisition.mul(new Decimal(1).minus(d)));

    const elim = (accountId: string, entityId: string | null, amount: Decimal, note: string) => {
      if (amount.isZero()) return;
      out.push({
        accountId,
        entityId,
        stage: "investment_elimination",
        localAmount: null,
        rate: null,
        amount,
        sourceType: "entity",
        sourceId: sub.id,
        note,
      });
    };
    elim(investmentAccount, parentId, cost.neg(), `Eliminate ${code(parentId)}'s investment in ${sub.code}`);
    elim(tag("share_capital"), sub.id, shareCapital, `Eliminate ${sub.code}'s share capital at acquisition`);
    elim(
      tag("retained_earnings"),
      sub.id,
      r2(acquisition.minus(shareCapital)),
      `Eliminate ${sub.code}'s pre-acquisition reserves`,
    );
    if (goodwill.isNeg()) {
      elim(tag("retained_earnings"), null, goodwill, `Bargain purchase gain on ${sub.code}`);
    } else {
      elim(tag("goodwill"), null, goodwill, `Goodwill on acquisition of ${sub.code}`);
    }
    elim(tag("nci_equity"), sub.id, nciAtAcquisition.neg(), `Non-controlling interest at acquisition in ${sub.code}`);

    if (nci.isZero()) continue;
    const nciPct = nci.mul(100).toDecimalPlaces(4).toString();
    const mi = (accountId: string, amount: Decimal, note: string) => {
      if (amount.isZero()) return;
      out.push({ accountId, entityId: sub.id, stage: "minority_interest", localAmount: null, rate: null, amount, sourceType: "entity", sourceId: sub.id, note });
      out.push({
        accountId: tag("nci_equity"),
        entityId: sub.id,
        stage: "minority_interest",
        localAmount: null,
        rate: null,
        amount: amount.neg(),
        sourceType: "entity",
        sourceId: sub.id,
        note: `${note} (to non-controlling interest)`,
      });
    };

    const ctaAccount = tag("translation_reserve");
    const equityExCta = sumFor(sub.id, (_, a) => a.type === "equity" && a.id !== ctaAccount && a.id !== tag("nci_equity")).neg();
    const cta = sumFor(sub.id, (_, a) => a.id === ctaAccount).neg().plus((ctaByEntity.get(sub.id) ?? ZERO).neg());
    const profit = sumFor(sub.id, (_, a) => a.type === "revenue" || a.type === "expense").neg();

    mi(tag("retained_earnings"), r2(equityExCta.minus(acquisition).mul(nci)), `${nciPct}% NCI share of ${sub.code}'s post-acquisition reserves`);
    mi(ctaAccount, r2(cta.mul(nci)), `${nciPct}% NCI share of ${sub.code}'s translation reserve`);
    mi(tag("nci_profit"), r2(profit.mul(nci)), `${nciPct}% NCI share of ${sub.code}'s profit for the period`);
  }

  /* ---------- 4. Approved group adjustments ---------- */
  for (const j of input.journalLines) {
    if (!accountById.has(j.accountId)) continue;
    out.push({
      accountId: j.accountId,
      entityId: j.entityId,
      stage: "adjustment",
      localAmount: null,
      rate: null,
      amount: r2(j.amount),
      sourceType: "journal_line",
      sourceId: j.id,
      note: `Journal #${j.journalNumber}${j.memo ? `: ${j.memo}` : ""}`,
    });
  }

  const total = out.reduce((s, l) => s.plus(l.amount), ZERO);
  if (!total.isZero()) {
    warnings.push(`Consolidated trial balance is out of balance by ${total.toFixed(2)}. Check entity trial balances and journals.`);
  }

  return { lines: out, icPairs: [...pairs.values()], warnings, errors, includedEntityIds: [...included] };
}
