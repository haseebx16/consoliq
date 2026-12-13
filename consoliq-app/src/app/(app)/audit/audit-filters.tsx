"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useT } from "@/i18n/provider";
import { AUDIT_AREAS } from "@/lib/audit-labels";

export function AuditFilters({
  users,
  values,
}: {
  users: { id: string; email: string; name: string }[];
  values: { user: string; area: string; from: string; to: string };
}) {
  const { t } = useT();
  return (
    <form className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
        {t("audit.person")}
        <NativeSelect name="user" defaultValue={values.user} className="min-w-48">
          <option value="">{t("audit.anyone")}</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.email})
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
        {t("audit.activity")}
        <NativeSelect name="area" defaultValue={values.area} className="min-w-44">
          <option value="">{t("audit.everything")}</option>
          {AUDIT_AREAS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
        {t("audit.from")}
        <Input type="date" name="from" defaultValue={values.from} className="h-8" />
      </label>
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
        {t("audit.to")}
        <Input type="date" name="to" defaultValue={values.to} className="h-8" />
      </label>
      <Button type="submit" size="sm">
        {t("common.apply")}
      </Button>
      <Link href="/audit" className="text-sm text-muted-foreground hover:text-foreground">
        {t("common.clear")}
      </Link>
    </form>
  );
}
