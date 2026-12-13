import "server-only";
import { cookies } from "next/headers";
import { isLocale, messagesFor, translate, type Locale } from "@/i18n";

export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get("consoliq_locale")?.value;
  return isLocale(v) ? v : "en";
}

export async function getT() {
  const locale = await getLocale();
  const messages = messagesFor(locale);
  return {
    locale,
    dir: locale === "ar" ? ("rtl" as const) : ("ltr" as const),
    t: (key: string, vars?: Record<string, string | number>) => translate(messages, key, vars),
  };
}
