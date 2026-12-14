import { Brand } from "@/components/brand";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getT } from "@/i18n/get-locale";

export async function AuthShell({ children }: { children: React.ReactNode }) {
  const { t } = await getT();
  return (
    <main className="grid min-h-screen flex-1 lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-sidebar p-12 text-sidebar-foreground lg:flex lg:flex-col">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -end-40 size-[32rem] rounded-full bg-sidebar-primary/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-48 -start-32 size-[28rem] rounded-full bg-chart-3/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:44px_44px]"
        />

        <div className="relative flex items-center justify-between">
          <Brand inverted size="lg" />
          <LanguageSwitcher inverted />
        </div>

        <div className="relative flex flex-1 flex-col justify-center">
          <div className="max-w-lg">
            <p className="text-sm font-medium tracking-wide text-sidebar-primary">{t("login.kicker")}</p>
            <h1 className="mt-3 text-4xl leading-tight font-semibold text-white">{t("login.headline")}</h1>
            <p className="mt-4 text-base text-sidebar-foreground/80">{t("login.blurb")}</p>
          </div>
        </div>

        <div className="relative flex flex-wrap gap-x-6 gap-y-2 text-xs text-sidebar-foreground/60">
          <span>{t("login.foot1")}</span>
          <span>{t("login.foot2")}</span>
          <span>{t("login.foot3")}</span>
        </div>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center justify-between lg:hidden">
            <Brand size="lg" />
            <LanguageSwitcher />
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
