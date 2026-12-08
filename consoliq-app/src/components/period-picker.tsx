"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarRange } from "lucide-react";

export function PeriodPicker({
  periods,
  selectedId,
}: {
  periods: { id: string; label: string; locked: boolean }[];
  selectedId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <label className="flex h-9 items-center gap-2 rounded-lg border bg-card px-3 text-sm shadow-xs">
      <CalendarRange className="size-4 text-muted-foreground" />
      <select
        className="bg-transparent font-medium outline-none"
        value={selectedId}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          next.set("period", e.target.value);
          router.push(`${pathname}?${next.toString()}`);
        }}
      >
        {periods.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
            {p.locked ? " (locked)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
