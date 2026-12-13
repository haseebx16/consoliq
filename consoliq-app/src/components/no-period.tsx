import { CalendarRange } from "lucide-react";
import { Card } from "@/components/ui/card";
import { getT } from "@/i18n/get-locale";

export async function NoPeriod() {
  const { t } = await getT();
  return (
    <Card className="items-center gap-3 py-16 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
        <CalendarRange className="size-6" />
      </div>
      <p className="font-medium">{t("noPeriod.title")}</p>
      <p className="text-sm text-muted-foreground">{t("noPeriod.body")}</p>
    </Card>
  );
}
