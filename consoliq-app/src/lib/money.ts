import Decimal from "decimal.js";

/**
 * Parses amounts as accountants write them: "1,234.56", "(1,234.56)", "-1234.56", "1 234,56", "SAR 1,000".
 * Returns null for blanks and throws for anything else that isn't a number.
 */
export function parseAmount(raw: string): Decimal | null {
  let s = raw.trim();
  if (s === "" || s === "-") return null;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s
    .replace(/^[A-Z]{3}\s*/, "")
    .replace(/\s*[A-Z]{3}$/, "")
    .replace(/[\s\u00A0]/g, "");
  if (s.endsWith("-")) {
    negative = !negative;
    s = s.slice(0, -1);
  }

  // European format: "1.234,56" or "1234,56"
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }

  if (!/^-?\d*\.?\d+(e-?\d+)?$/i.test(s)) throw new Error(`"${raw}" is not a valid amount`);
  const d = new Decimal(s).toDecimalPlaces(2);
  return negative ? d.neg() : d;
}

export function toMoneyString(d: Decimal) {
  return d.toFixed(2);
}
