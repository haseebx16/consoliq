import Link from "next/link";
import { Fragment } from "react";
import Decimal from "decimal.js";
import { Card } from "@/components/ui/card";
import { formatAmount } from "@/lib/format";
import { getT } from "@/i18n/get-locale";
import type { ReconEntityCol, ReconRow, ReportAccount } from "@/lib/reports";

function displayRecon(type: ReportAccount["type"], amount: Decimal) {
  if (type === "asset" || type === "expense") return amount;
  return amount.neg();
}

function cellAmount(type: ReportAccount["type"], amount: Decimal) {
  if (amount.isZero()) return <span className="text-muted-foreground/50">–</span>;
  return formatAmount(displayRecon(type, amount));
}

function dashOrAmount(n: Decimal) {
  return n.isZero() ? <span className="text-muted-foreground/50">–</span> : formatAmount(n);
}

function sumCol(rows: ReconRow[], pick: (r: ReconRow) => Decimal) {
  return rows.reduce((s, r) => s.plus(displayRecon(r.type, pick(r))), new Decimal(0));
}

const ADJ_COLS = [
  { key: "ic" as const, labelKey: "matrix.ic", hintKey: "matrix.icHint", className: "bg-rose-50/80 dark:bg-rose-950/30" },
  { key: "nci" as const, labelKey: "matrix.nci", hintKey: "matrix.nciHint", className: "bg-violet-50/80 dark:bg-violet-950/30" },
  {
    key: "fx" as const,
    labelKey: "matrix.fx",
    hintKey: "matrix.fxHint",
    className: "bg-sky-50/90 dark:bg-sky-950/30",
  },
  {
    key: "other" as const,
    labelKey: "matrix.other",
    hintKey: "matrix.otherHint",
    className: "bg-amber-50/80 dark:bg-amber-950/25",
  },
];

function adjValue(r: ReconRow, key: (typeof ADJ_COLS)[number]["key"]) {
  if (key === "ic") return r.intercompany;
  if (key === "nci") return r.nci;
  if (key === "fx") return r.fxDifference;
  return r.otherAdjustments;
}

const th = "px-2 py-2 align-bottom font-medium whitespace-nowrap";
const td = "px-2 py-2 align-middle whitespace-nowrap";

export async function ConsolidationMatrix({
  title,
  period,
  currency,
  entities,
  rows,
  runId,
  sectionTypes,
  footerMode = "none",
}: {
  title?: string;
  period: string;
  currency: string;
  entities: ReconEntityCol[];
  rows: ReconRow[];
  runId: string;
  sectionTypes: ReportAccount["type"][];
  footerMode?: "bs" | "pl" | "none";
}) {
  const { t } = await getT();
  const scoped = rows.filter((r) => sectionTypes.includes(r.type));
  const headerBg = "bg-sky-50 dark:bg-sky-950/40";
  const typeLabel = (type: string) => t(`types.${type}`);

  return (
    <Card className="gap-0 overflow-hidden p-0">
      {title && (
        <div className="border-b px-6 py-4">
          <p className="text-xs font-medium text-muted-foreground">{period}</p>
          <h2 className="mt-0.5 text-lg font-semibold">{title}</h2>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full caption-bottom text-sm">
          <thead>
            <tr className={`border-b ${headerBg}`}>
              <th className={`sticky start-0 z-20 min-w-52 ${th} ${headerBg} ps-4 text-start text-[11px] font-semibold tracking-wide uppercase`}>
                {t("matrix.account")}
              </th>
              {entities.map((e) => (
                <th key={e.id} className={`min-w-[7.5rem] ${th} text-end ${headerBg}`} title={e.name}>
                  <div className="text-[11px] font-semibold tracking-wide uppercase">{e.code}</div>
                  <div className="text-[10px] font-normal tracking-normal text-muted-foreground normal-case">
                    {e.currency} → {currency}
                  </div>
                </th>
              ))}
              {ADJ_COLS.map((c) => (
                <th key={c.key} className={`min-w-[7.5rem] ${th} text-end ${c.className}`}>
                  <div className="text-[11px] font-semibold tracking-wide uppercase">{t(c.labelKey)}</div>
                  <div className="text-[10px] font-normal tracking-normal text-muted-foreground normal-case">{t(c.hintKey)}</div>
                </th>
              ))}
              <th className={`min-w-32 ${th} pe-4 text-end ${headerBg}`}>
                <div className="text-[11px] font-semibold tracking-wide uppercase">{t("matrix.consolidated")}</div>
                <div className="text-[10px] font-normal tracking-normal text-muted-foreground normal-case">
                  {currency}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {sectionTypes.map((type) => {
              const sectionRows = scoped.filter((r) => r.type === type).sort((a, b) => a.code.localeCompare(b.code));
              if (!sectionRows.length) return null;
              const colCount = 1 + entities.length + ADJ_COLS.length + 1;
              return (
                <Fragment key={type}>
                  <tr className={`border-b ${headerBg}`}>
                    <td
                      colSpan={colCount}
                      className={`sticky start-0 z-10 ${td} ${headerBg} ps-4 py-2 text-[11px] font-semibold tracking-wide text-sky-900 uppercase dark:text-sky-100`}
                    >
                      {typeLabel(type)}
                    </td>
                  </tr>
                  {sectionRows.map((r) => {
                    const href = `/reports/drilldown?run=${runId}&account=${r.accountId}`;
                    return (
                      <tr key={r.accountId} className="group border-b hover:bg-muted/40">
                        <td className={`sticky start-0 z-10 bg-background ${td} ps-4`}>
                          <Link href={href} className="group-hover:text-primary group-hover:underline">
                            <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                            <span className="ms-1.5">{r.name}</span>
                          </Link>
                        </td>
                        {entities.map((e) => (
                          <td key={e.id} className={`${td} text-end tabular-nums`}>
                            {cellAmount(r.type, r.byEntity[e.id] ?? new Decimal(0))}
                          </td>
                        ))}
                        {ADJ_COLS.map((c) => (
                          <td key={c.key} className={`${td} text-end tabular-nums ${c.className}`}>
                            {cellAmount(r.type, adjValue(r, c.key))}
                          </td>
                        ))}
                        <td className={`${td} ${headerBg} pe-4 text-end font-semibold tabular-nums`}>
                          <Link href={href} className="hover:text-primary hover:underline">
                            {cellAmount(r.type, r.consolidated)}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className={`border-b font-semibold ${headerBg}`}>
                    <td className={`sticky start-0 z-10 ${td} ${headerBg} ps-4`}>
                      {t("matrix.total", { type: typeLabel(type) })}
                    </td>
                    {entities.map((e) => (
                      <td key={e.id} className={`${td} text-end tabular-nums`}>
                        {dashOrAmount(
                          sectionRows.reduce(
                            (s, r) => s.plus(displayRecon(r.type, r.byEntity[e.id] ?? new Decimal(0))),
                            new Decimal(0),
                          ),
                        )}
                      </td>
                    ))}
                    {ADJ_COLS.map((c) => (
                      <td key={c.key} className={`${td} text-end tabular-nums ${c.className}`}>
                        {dashOrAmount(
                          sectionRows.reduce((s, r) => s.plus(displayRecon(r.type, adjValue(r, c.key))), new Decimal(0)),
                        )}
                      </td>
                    ))}
                    <td className={`${td} pe-4 text-end tabular-nums ${headerBg}`}>
                      {dashOrAmount(sumCol(sectionRows, (r) => r.consolidated))}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {footerMode === "bs" && (
        <MatrixFooter
          lines={[
            {
              label: t("matrix.footerAssets"),
              amount: sumCol(
                scoped.filter((r) => r.type === "asset"),
                (r) => r.consolidated,
              ),
            },
            {
              label: t("matrix.footerLe"),
              amount: sumCol(
                scoped.filter((r) => r.type === "liability" || r.type === "equity"),
                (r) => r.consolidated,
              ),
            },
          ]}
        />
      )}
      {footerMode === "pl" && (
        <MatrixFooter
          lines={[
            {
              label: t("matrix.footerPl"),
              amount: sumCol(
                scoped.filter((r) => r.type === "revenue"),
                (r) => r.consolidated,
              ).minus(
                sumCol(
                  scoped.filter((r) => r.type === "expense"),
                  (r) => r.consolidated,
                ),
              ),
            },
          ]}
        />
      )}
    </Card>
  );
}

function MatrixFooter({ lines }: { lines: { label: string; amount: Decimal }[] }) {
  return (
    <div className="border-t bg-secondary/40 px-6 py-4">
      {lines.map((f) => (
        <div key={f.label} className="flex items-center justify-between py-1">
          <span className="font-semibold">{f.label}</span>
          <span className="text-lg font-semibold tabular-nums">{formatAmount(f.amount)}</span>
        </div>
      ))}
    </div>
  );
}

export const BS_TYPES = ["asset", "liability", "equity"] as const;
export const PL_TYPES = ["revenue", "expense"] as const;
export const ALL_STATEMENT_TYPES = [...BS_TYPES, ...PL_TYPES] as ReportAccount["type"][];
