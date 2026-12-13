import { ar } from "./ar";
import { en, type Messages } from "./en";

export const LOCALES = ["en", "ar"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_COOKIE = "consoliq_locale";

export function isLocale(v: string | undefined | null): v is Locale {
  return v === "en" || v === "ar";
}

export function messagesFor(locale: Locale): Messages {
  return locale === "ar" ? ar : en;
}

export function translate(messages: Messages, key: string, vars?: Record<string, string | number>) {
  const parts = key.split(".");
  let cur: unknown = messages;
  for (const p of parts) {
    if (!cur || typeof cur !== "object") return key;
    cur = (cur as Record<string, unknown>)[p];
  }
  if (typeof cur !== "string") return key;
  return cur.replace(/\{(\w+)\}/g, (_, name: string) => String(vars?.[name] ?? `{${name}}`));
}
