"use client";

function formatCompact(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${abs.toFixed(0)}`;
}

export type WaterfallBar = {
  label: string;
  value: number;
  kind: "add" | "sub" | "total";
};

export function WaterfallChart({ bars, unit }: { bars: WaterfallBar[]; unit?: string }) {
  if (!bars.length || bars.every((b) => b.value === 0 && b.kind !== "total")) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-dashed bg-muted/30 px-4 text-center text-sm text-muted-foreground">
        Run consolidation to build the profit bridge
      </div>
    );
  }

  let running = 0;
  const laid = bars.map((bar) => {
    if (bar.kind === "total") {
      return { ...bar, base: 0, top: bar.value, display: bar.value };
    }
    const base = running;
    running += bar.value;
    const top = running;
    return {
      ...bar,
      base: Math.min(base, top),
      top: Math.max(base, top),
      display: bar.value,
    };
  });

  const max = Math.max(...laid.flatMap((b) => [Math.abs(b.base), Math.abs(b.top), Math.abs(b.display)]), 1);
  const rangeMin = Math.min(0, ...laid.map((b) => b.base), ...laid.map((b) => b.top));
  const rangeMax = Math.max(0, ...laid.map((b) => b.base), ...laid.map((b) => b.top), max);
  const span = rangeMax - rangeMin || 1;

  return (
    <div>
      <div className="flex h-56 items-stretch gap-2 sm:gap-3">
        {laid.map((bar) => {
          const bottomPct = ((bar.base - rangeMin) / span) * 100;
          const heightPct = Math.max(2, ((bar.top - bar.base) / span) * 100);
          const color =
            bar.kind === "total"
              ? "var(--primary)"
              : bar.kind === "add"
                ? "var(--chart-2)"
                : "var(--destructive)";
          return (
            <div key={bar.label} className="flex min-w-0 flex-1 flex-col items-center">
              <span className="mb-1 text-[10px] font-medium tabular-nums text-muted-foreground">
                {formatCompact(bar.display)}
              </span>
              <div className="relative w-full flex-1">
                <div
                  className="absolute inset-x-1 rounded-md sm:inset-x-2"
                  style={{
                    bottom: `${bottomPct}%`,
                    height: `${heightPct}%`,
                    background: color,
                    opacity: bar.kind === "total" ? 1 : 0.9,
                  }}
                  title={`${bar.label}: ${formatCompact(bar.display)}${unit ? ` ${unit}` : ""}`}
                />
              </div>
              <span className="mt-2 w-full truncate text-center text-xs font-medium">{bar.label}</span>
            </div>
          );
        })}
      </div>
      {unit && (
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Green adds to profit, red reduces it. Amounts in {unit}.
        </p>
      )}
    </div>
  );
}
