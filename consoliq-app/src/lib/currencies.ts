/** ISO 4217 codes used for functional and presentation currency pickers. */
export const CURRENCY_CODES = [
  "SAR",
  "AED",
  "BHD",
  "KWD",
  "OMR",
  "QAR",
  "USD",
  "EUR",
  "GBP",
  "CHF",
  "JPY",
  "CNY",
  "INR",
  "PKR",
  "EGP",
  "JOD",
  "TRY",
  "SGD",
  "HKD",
  "AUD",
  "CAD",
  "ZAR",
  "MYR",
  "IDR",
] as const;

export const CURRENCY_NAMES: Record<(typeof CURRENCY_CODES)[number], string> = {
  SAR: "Saudi Riyal",
  AED: "UAE Dirham",
  BHD: "Bahraini Dinar",
  KWD: "Kuwaiti Dinar",
  OMR: "Omani Rial",
  QAR: "Qatari Riyal",
  USD: "US Dollar",
  EUR: "Euro",
  GBP: "Pound Sterling",
  CHF: "Swiss Franc",
  JPY: "Japanese Yen",
  CNY: "Chinese Yuan",
  INR: "Indian Rupee",
  PKR: "Pakistani Rupee",
  EGP: "Egyptian Pound",
  JOD: "Jordanian Dinar",
  TRY: "Turkish Lira",
  SGD: "Singapore Dollar",
  HKD: "Hong Kong Dollar",
  AUD: "Australian Dollar",
  CAD: "Canadian Dollar",
  ZAR: "South African Rand",
  MYR: "Malaysian Ringgit",
  IDR: "Indonesian Rupiah",
};

export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export function isCurrencyCode(value: string): value is CurrencyCode {
  return (CURRENCY_CODES as readonly string[]).includes(value);
}
