import Link from "next/link";
import Decimal from "decimal.js";
import { formatAmount } from "@/lib/format";
import { getT } from "@/i18n/get-locale";
import type { ReportAccount } from "@/lib/reports";

function dash(n: Decimal) {
  return n.isZero() ? <span className="text-muted-foreground/50">–</span> : formatAmount(n);
}

function bsDisplay(a: ReportAccount) {
  return a.type === "asset" ? a.amount : a.amount.neg();
}

function plDisplay(a: ReportAccount) {
  return a.amount.neg();
}

function sum(accounts: ReportAccount[], display: (a: ReportAccount) => Decimal) {
  return accounts.reduce((s, a) => s.plus(display(a)), new Decimal(0));
}

function isCogs(a: ReportAccount) {
  const cat = (a.category ?? "").toLowerCase();
  return a.type === "expense" && (cat.includes("cost") || /^5/.test(a.code) || /cost of/i.test(a.name));
}

function isNciProfit(a: ReportAccount) {
  return a.systemTag === "nci_profit" || /non-controlling/i.test(a.name);
}

function visible(a: ReportAccount) {
  return !a.amount.isZero() || a.isIntercompany || Boolean(a.systemTag);
}

type Row = {
  key: string;
  label: string;
  code?: string;
  amount: Decimal | null;
  href?: string;
  kind: "section" | "line" | "total" | "highlight";
};

function StatementCard({
  title,
  orgName,
  period,
  rows,
}: {
  title: string;
  orgName: string;
  period: string;
  rows: Row[];
}) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="border-b px-6 py-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {orgName} · {period}
        </p>
      </div>
      <table className="w-full text-sm">
        <tbody>
          {rows.map((r) => {
            if (r.kind === "section") {
              return (
                <tr key={r.key} className="bg-sky-50 dark:bg-sky-950/40">
                  <td colSpan={2} className="px-6 py-2 text-[13px] font-semibold text-sky-900 dark:text-sky-100">
                    {r.label}
                  </td>
                </tr>
              );
            }
            const rowClass =
              r.kind === "highlight"
                ? "bg-sky-50/80 font-semibold dark:bg-sky-950/30"
                : r.kind === "total"
                  ? "font-semibold"
                  : "";
            const amount = r.amount ?? new Decimal(0);
            return (
              <tr key={r.key} className={`border-b border-border/60 ${rowClass}`}>
                <td className={`px-6 py-2.5 ${r.kind === "total" || r.kind === "highlight" ? "" : "text-foreground/90"}`}>
                  {r.href ? (
                    <Link href={r.href} className="hover:text-primary hover:underline">
                      {r.code ? (
                        <>
                          <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                          <span className="ms-1.5">{r.label}</span>
                        </>
                      ) : (
                        r.label
                      )}
                    </Link>
                  ) : r.code ? (
                    <>
                      <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                      <span className="ms-1.5">{r.label}</span>
                    </>
                  ) : (
                    r.label
                  )}
                </td>
                <td className="px-6 py-2.5 text-end tabular-nums">{dash(amount)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export async function BalanceSheetStatement({
  orgName,
  period,
  accounts,
  runId,
}: {
  orgName: string;
  period: string;
  accounts: ReportAccount[];
  runId: string;
}) {
  const { t } = await getT();
  const assets = accounts.filter((a) => a.type === "asset" && visible(a));
  const liabilities = accounts.filter((a) => a.type === "liability" && visible(a));
  const nciEq = accounts.filter((a) => a.type === "equity" && a.systemTag === "nci_equity");
  const ownerEq = accounts.filter((a) => a.type === "equity" && a.systemTag !== "nci_equity" && visible(a));
  const pl = accounts.filter((a) => a.type === "revenue" || a.type === "expense");
  const profitOwners = sum(pl, (a) => a.amount).neg();

  const href = (id: string) => `/reports/drilldown?run=${runId}&account=${id}`;
  const line = (a: ReportAccount): Row => ({
    key: a.accountId,
    code: a.code,
    label: a.name,
    amount: bsDisplay(a),
    href: href(a.accountId),
    kind: "line",
  });

  const totalAssets = sum(assets, bsDisplay);
  const totalOwnerEq = sum(ownerEq, bsDisplay).plus(profitOwners);
  const totalNci = sum(nciEq, bsDisplay);
  const totalEquity = totalOwnerEq.plus(totalNci);
  const totalLiab = sum(liabilities, bsDisplay);
  const totalEqLiab = totalEquity.plus(totalLiab);

  const rows: Row[] = [
    { key: "sec-a", label: t("types.asset"), amount: null, kind: "section" },
    ...assets.map(line),
    { key: "tot-a", label: t("reports.totalAssets"), amount: totalAssets, kind: "highlight" },
    { key: "sec-e", label: t("types.equity"), amount: null, kind: "section" },
    ...ownerEq.map(line),
    {
      key: "profit-owners",
      label: t("reports.profitOwners"),
      amount: profitOwners,
      kind: "line",
    },
    {
      key: "tot-owner",
      label: t("reports.equityOwners"),
      amount: totalOwnerEq,
      kind: "total",
    },
    ...nciEq.map((a) => ({ ...line(a) })),
    { key: "tot-e", label: t("reports.totalEquity"), amount: totalEquity, kind: "highlight" },
    { key: "sec-l", label: t("types.liability"), amount: null, kind: "section" },
    ...liabilities.map(line),
    { key: "tot-l", label: t("reports.totalLiabilities"), amount: totalLiab, kind: "highlight" },
    {
      key: "tot-el",
      label: t("reports.totalEqLiab"),
      amount: totalEqLiab,
      kind: "highlight",
    },
  ];

  return (
    <StatementCard
      title={t("reports.bsTitle")}
      orgName={orgName}
      period={period}
      rows={rows}
    />
  );
}

export async function IncomeStatement({
  orgName,
  period,
  accounts,
  runId,
}: {
  orgName: string;
  period: string;
  accounts: ReportAccount[];
  runId: string;
}) {
  const { t } = await getT();
  const href = (id: string) => `/reports/drilldown?run=${runId}&account=${id}`;
  const line = (a: ReportAccount): Row => ({
    key: a.accountId,
    code: a.code,
    label: a.name,
    amount: plDisplay(a),
    href: href(a.accountId),
    kind: "line",
  });

  const nci = accounts.filter(isNciProfit);
  const revenue = accounts.filter((a) => a.type === "revenue" && visible(a));
  const cogs = accounts.filter((a) => a.type === "expense" && isCogs(a) && !isNciProfit(a) && visible(a));
  const opex = accounts.filter((a) => a.type === "expense" && !isCogs(a) && !isNciProfit(a) && visible(a));

  const totalRevenue = sum(revenue, plDisplay);
  const totalCogs = sum(cogs, plDisplay);
  const gross = totalRevenue.plus(totalCogs);
  const profitPeriod = sum([...revenue, ...cogs, ...opex], plDisplay);
  const nciAmt = sum(nci, plDisplay);
  const profitOwners = profitPeriod.plus(nciAmt);

  const rows: Row[] = [
    ...revenue.map(line),
    { key: "tot-rev", label: t("reports.totalRevenue"), amount: totalRevenue, kind: "total" },
    ...cogs.map(line),
    { key: "gross", label: t("reports.grossProfit"), amount: gross, kind: "highlight" },
    ...opex.map(line),
    { key: "profit", label: t("reports.profitPeriod"), amount: profitPeriod, kind: "highlight" },
    ...nci.map(line),
    {
      key: "parent",
      label: t("reports.profitParent"),
      amount: profitOwners,
      kind: "highlight",
    },
  ];

  return (
    <StatementCard
      title={t("reports.isTitle")}
      orgName={orgName}
      period={period}
      rows={rows}
    />
  );
}
