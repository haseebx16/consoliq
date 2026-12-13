import "server-only";

import Decimal from "decimal.js";
import { UserError } from "@/lib/action";

export const FX_PROVIDER = "currency-api";

type MarketQuote = { rate: Decimal; asOf: string };

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function ymd(year: number, month: number, day: number) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function shiftDate(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

async function fetchJson(url: string) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;
  return (await res.json()) as Record<string, unknown>;
}

async function quoteFromCurrencyApi(from: string, to: string, date: string | "latest"): Promise<MarketQuote | null> {
  const base = from.toLowerCase();
  const quote = to.toLowerCase();
  const dates = date === "latest" ? (["latest"] as const) : ([date, ...Array.from({ length: 5 }, (_, i) => shiftDate(date, -(i + 1)))] as string[]);

  for (const d of dates) {
    const url =
      d === "latest"
        ? `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${base}.min.json`
        : `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${d}/v1/currencies/${base}.min.json`;
    const json = await fetchJson(url);
    if (!json) continue;
    const table = json[base];
    if (!table || typeof table !== "object") continue;
    const n = (table as Record<string, unknown>)[quote];
    if (typeof n !== "number" || !(n > 0)) continue;
    return { rate: new Decimal(n), asOf: typeof json.date === "string" ? json.date : d };
  }
  return null;
}

async function quoteFromOpenErApi(from: string, to: string): Promise<MarketQuote | null> {
  const json = await fetchJson(`https://open.er-api.com/v6/latest/${from.toUpperCase()}`);
  if (!json || json.result !== "success") return null;
  const rates = json.rates;
  if (!rates || typeof rates !== "object") return null;
  const n = (rates as Record<string, unknown>)[to.toUpperCase()];
  if (typeof n !== "number" || !(n > 0)) return null;
  return { rate: new Decimal(n), asOf: typeof json.time_last_update_utc === "string" ? json.time_last_update_utc : "latest" };
}

/** Presentation units per 1 unit of `from` (e.g. presentation currency per 1 USD). */
export async function marketRate(from: string, to: string, date: string | "latest"): Promise<MarketQuote> {
  if (from.toUpperCase() === to.toUpperCase()) return { rate: new Decimal(1), asOf: date === "latest" ? new Date().toISOString().slice(0, 10) : date };

  const primary = await quoteFromCurrencyApi(from, to, date);
  if (primary) return primary;
  if (date === "latest") {
    const fallback = await quoteFromOpenErApi(from, to);
    if (fallback) return fallback;
  }
  throw new UserError(`No market rate for 1 ${from} in ${to}.`);
}

export type AutoFxRow = {
  currency: string;
  closing: string;
  average: string;
  historical: string;
};

/** Closing = latest (or period-end if the month is closed). Average = mean of start / mid / close. Historical = period start. */
export async function autoRatesForPeriod(opts: {
  currencies: string[];
  presentation: string;
  year: number;
  month: number;
}): Promise<AutoFxRow[]> {
  const { currencies, presentation, year, month } = opts;
  const last = lastDayOfMonth(year, month);
  const periodEnd = ymd(year, month, last);
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  // Don't request market dates that have not happened yet (current / future periods).
  const clamp = (iso: string) => (iso > todayIso ? todayIso : iso);
  const start = clamp(ymd(year, month, 1));
  const mid = clamp(ymd(year, month, Math.min(15, last)));
  const monthEnded = periodEnd < todayIso;
  const closingDate: string | "latest" = monthEnded ? periodEnd : "latest";

  return Promise.all(
    currencies.map(async (currency) => {
      const [closing, historical, startQ, midQ] = await Promise.all([
        marketRate(currency, presentation, closingDate),
        marketRate(currency, presentation, start),
        marketRate(currency, presentation, start),
        marketRate(currency, presentation, mid),
      ]);
      const average = startQ.rate.plus(midQ.rate).plus(closing.rate).div(3);
      return {
        currency,
        closing: closing.rate.toFixed(8),
        average: average.toFixed(8),
        historical: historical.rate.toFixed(8),
      };
    }),
  );
}
