"use client";

import { useTransition } from "react";
import { setLocale } from "@/i18n/set-locale";
import { useT } from "@/i18n/provider";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ inverted = false }: { inverted?: boolean }) {
  const { locale } = useT();
  const [pending, start] = useTransition();

  return (
    <div
      className={cn(
        "flex rounded-xl border p-1 text-sm font-medium",
        inverted ? "border-sidebar-border" : "border-border",
      )}
      title="Language"
    >
      {(["en", "ar"] as const).map((code) => (
        <button
          key={code}
          type="button"
          disabled={pending}
          onClick={() => start(() => setLocale(code))}
          className={cn(
            "rounded-lg px-3.5 py-1.5 transition-colors",
            locale === code
              ? inverted
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "bg-muted text-foreground"
              : inverted
                ? "text-sidebar-foreground/60 hover:text-sidebar-accent-foreground"
                : "text-muted-foreground hover:text-foreground",
          )}
        >
          {code === "en" ? "EN" : "عربي"}
        </button>
      ))}
    </div>
  );
}
