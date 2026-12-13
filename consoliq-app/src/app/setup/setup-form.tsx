"use client";

import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/i18n/provider";
import { useAction } from "@/hooks/use-action";
import { completeSetup } from "./actions";

export function SetupForm() {
  const router = useRouter();
  const { pending, run } = useAction();
  const { t } = useT();

  return (
    <div>
      <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
        {t("setup.badge")}
      </span>
      <h2 className="mt-4 text-2xl font-semibold tracking-tight">{t("setup.title")}</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">{t("setup.subtitle")}</p>

      <form
        action={(formData) => run(() => completeSetup(formData), () => router.replace("/login"))}
        className="mt-8 space-y-5"
      >
        <div className="space-y-2">
          <Label htmlFor="orgName">{t("setup.orgName")}</Label>
          <Input id="orgName" name="orgName" placeholder="e.g. Al Noor Holding Group" className="h-10" required />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name">{t("setup.yourName")}</Label>
            <Input id="name" name="name" className="h-10" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">{t("setup.email")}</Label>
            <Input id="email" name="email" type="email" className="h-10" required />
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="password">{t("setup.password")}</Label>
            <Input id="password" name="password" type="password" minLength={10} className="h-10" required />
            <p className="text-xs text-muted-foreground">{t("setup.passwordHint")}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">{t("setup.confirmPassword")}</Label>
            <Input id="confirmPassword" name="confirmPassword" type="password" minLength={10} className="h-10" required />
          </div>
        </div>
        <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          {pending ? t("setup.creating") : t("setup.create")}
          {!pending && <ArrowRight />}
        </Button>
      </form>
    </div>
  );
}
