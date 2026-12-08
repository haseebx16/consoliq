import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { consolidate, type EngineAccount, type EngineInput, type EngineLine } from "./engine";

const D = (v: number | string) => new Decimal(v);

const accounts: EngineAccount[] = [
  { id: "INV", code: "1300", type: "asset", rateType: "closing", systemTag: "investment_in_subsidiaries" },
  { id: "GW", code: "1250", type: "asset", rateType: "closing", systemTag: "goodwill" },
  { id: "CASH", code: "1800", type: "asset", rateType: "closing", systemTag: null },
  { id: "ICREC", code: "1650", type: "asset", rateType: "closing", systemTag: null },
  { id: "ICPAY", code: "2550", type: "liability", rateType: "closing", systemTag: null },
  { id: "ICD", code: "2990", type: "liability", rateType: "closing", systemTag: "ic_difference" },
  { id: "SC", code: "3000", type: "equity", rateType: "historical", systemTag: "share_capital" },
  { id: "RE", code: "3200", type: "equity", rateType: "historical", systemTag: "retained_earnings" },
  { id: "CTA", code: "3300", type: "equity", rateType: "historical", systemTag: "translation_reserve" },
  { id: "NCI", code: "3900", type: "equity", rateType: "historical", systemTag: "nci_equity" },
  { id: "REV", code: "4000", type: "revenue", rateType: "average", systemTag: null },
  { id: "EXP", code: "6000", type: "expense", rateType: "average", systemTag: null },
  { id: "NCIP", code: "8900", type: "expense", rateType: "average", systemTag: "nci_profit" },
];

let n = 0;
const line = (entityId: string, accountId: string, amount: number, partnerId: string | null = null): EngineLine => ({
  id: `L${++n}`,
  entityId,
  accountId,
  amount: D(amount),
  partnerId,
});

function baseInput(overrides: Partial<EngineInput> = {}): EngineInput {
  return {
    presentationCurrency: "SAR",
    entities: [
      { id: "P", code: "P", parentId: null, functionalCurrency: "SAR", method: "full", ownershipPct: D(100), effectivePct: D(100), acquisitionEquity: null },
      { id: "S", code: "S", parentId: "P", functionalCurrency: "USD", method: "full", ownershipPct: D(80), effectivePct: D(80), acquisitionEquity: null },
    ],
    accounts,
    entitiesWithData: new Set(["P", "S"]),
    lines: [
      // Parent, SAR
      line("P", "INV", 3000, "S"),
      line("P", "ICREC", 375, "S"),
      line("P", "CASH", 1625),
      line("P", "SC", -4000),
      line("P", "RE", -500),
      line("P", "REV", -1000),
      line("P", "EXP", 500),
      // Subsidiary, USD
      line("S", "CASH", 1500),
      line("S", "ICPAY", -100, "P"),
      line("S", "SC", -1000),
      line("S", "RE", -200),
      line("S", "REV", -600),
      line("S", "EXP", 400),
    ],
    rates: [{ currency: "USD", closing: D("3.75"), average: D("3.70"), historical: D("3.60") }],
    journalLines: [],
    ...overrides,
  };
}

function totals(result: ReturnType<typeof consolidate>) {
  const byAccount = new Map<string, Decimal>();
  for (const l of result.lines) byAccount.set(l.accountId, (byAccount.get(l.accountId) ?? D(0)).plus(l.amount));
  return (id: string) => (byAccount.get(id) ?? D(0)).toNumber();
}

describe("consolidate", () => {
  const result = consolidate(baseInput());
  const t = totals(result);

  it("produces a balanced consolidated trial balance", () => {
    expect(result.errors).toEqual([]);
    const sum = result.lines.reduce((s, l) => s.plus(l.amount), D(0));
    expect(sum.toNumber()).toBe(0);
  });

  it("translates the subsidiary and books the difference to the translation reserve", () => {
    // S translated: 5625 − 375 − 3600 − 720 − 2220 + 1480 = 190 → CTA credit 190, of which 20% to NCI
    expect(t("CTA")).toBe(-152);
  });

  it("eliminates intercompany balances", () => {
    expect(t("ICREC")).toBe(0);
    expect(t("ICPAY")).toBe(0);
    expect(t("ICD")).toBe(0);
    expect(result.icPairs).toHaveLength(1);
    expect(result.icPairs[0].difference.toNumber()).toBe(0);
  });

  it("eliminates the investment and recognises goodwill", () => {
    // Cost 3000 − 80% × share capital at historical rate (1000 × 3.60 = 3600) = 120
    expect(t("INV")).toBe(0);
    expect(t("GW")).toBe(120);
    expect(t("SC")).toBe(-4000);
  });

  it("computes non-controlling interest on the subsidiary's net assets", () => {
    // S net assets in SAR: 3600 + 720 + 190 + 740 profit = 5250 → 20% = 1050
    expect(t("NCI")).toBe(-1050);
    expect(t("NCIP")).toBe(148);
    // Parent RE 500 + 80% of S's post-acquisition RE 720
    expect(t("RE")).toBe(-1076);
  });

  it("posts intercompany breaks to suspense and warns", () => {
    const input = baseInput();
    input.lines = input.lines.map((l) => (l.accountId === "ICPAY" ? { ...l, amount: D(-90) } : l));
    input.lines = input.lines.map((l) => (l.entityId === "S" && l.accountId === "CASH" ? { ...l, amount: D(1490) } : l));
    const r = consolidate(input);
    const tt = totals(r);
    expect(tt("ICD")).toBe(37.5);
    expect(r.warnings.some((w) => w.includes("Intercompany break"))).toBe(true);
    expect(r.lines.reduce((s, l) => s.plus(l.amount), D(0)).toNumber()).toBe(0);
  });

  it("uses net assets at acquisition when provided", () => {
    const input = baseInput();
    input.entities[1].acquisitionEquity = D(3750);
    const tt = totals(consolidate(input));
    expect(tt("GW")).toBe(0); // 3000 − 80% × 3750
    expect(tt("NCI")).toBe(-1050);
  });

  it("refuses to run without FX rates or system accounts", () => {
    expect(consolidate(baseInput({ rates: [] })).errors[0]).toMatch(/FX rates for USD/);
    expect(consolidate(baseInput({ accounts: accounts.filter((a) => a.id !== "GW") })).errors[0]).toMatch(/goodwill/);
  });

  it("excludes entities without data and their intercompany balances", () => {
    const r = consolidate(baseInput({ entitiesWithData: new Set(["P"]) }));
    expect(r.includedEntityIds).toEqual(["P"]);
    expect(r.warnings.some((w) => w.includes("S has no trial balance"))).toBe(true);
  });

  it("includes approved journals", () => {
    const r = consolidate(
      baseInput({
        journalLines: [
          { id: "J1", journalNumber: 1, entityId: "P", accountId: "EXP", amount: D(50), memo: "Accrual" },
          { id: "J2", journalNumber: 1, entityId: "P", accountId: "CASH", amount: D(-50), memo: "Accrual" },
        ],
      }),
    );
    expect(totals(r)("EXP")).toBe(500 + 1480 + 50);
    expect(r.lines.reduce((s, l) => s.plus(l.amount), D(0)).toNumber()).toBe(0);
  });
});
