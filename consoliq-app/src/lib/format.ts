import Decimal from "decimal.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function periodLabel(p: { year: number; month: number; specialPeriod?: number | null }) {
  const base = `${MONTHS[p.month - 1]} ${p.year}`;
  const sp = p.specialPeriod ?? 0;
  return sp > 0 ? `${base} / SP${sp}` : base;
}

export function formatPct(value: Decimal.Value, dp = 2) {
  return `${new Decimal(value).toDecimalPlaces(dp).toString()}%`;
}

export function formatAmount(value: Decimal.Value | null | undefined, dp = 2) {
  if (value === null || value === undefined) return "";
  const d = new Decimal(value);
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: dp,
    maximumFractionDigits: dp,
  }).format(d.abs().toNumber());
  return d.isNegative() ? `(${formatted})` : formatted;
}

export function formatDateTime(d: Date | string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(d));
}
