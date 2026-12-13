"use client";

import { createContext, useContext } from "react";
import { messagesFor, translate, type Locale } from "@/i18n";

const Ctx = createContext<{
  locale: Locale;
  t: (key: string, vars?: Record<string, string | number>) => string;
}>({
  locale: "en",
  t: (key) => key,
});

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const messages = messagesFor(locale);
  const t = (key: string, vars?: Record<string, string | number>) => translate(messages, key, vars);
  return <Ctx.Provider value={{ locale, t }}>{children}</Ctx.Provider>;
}

export function useT() {
  return useContext(Ctx);
}
