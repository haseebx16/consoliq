import Link from "next/link";
import { ArrowRight, CalendarRange } from "lucide-react";
import { Card } from "@/components/ui/card";

export function NoPeriod() {
  return (
    <Card className="items-center gap-3 py-16 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
        <CalendarRange className="size-6" />
      </div>
      <p className="font-medium">No reporting period yet</p>
      <p className="text-sm text-muted-foreground">An administrator needs to open a period first.</p>
      <Link href="/periods" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        Go to periods <ArrowRight className="size-3.5" />
      </Link>
    </Card>
  );
}
