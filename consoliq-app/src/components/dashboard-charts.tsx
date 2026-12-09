const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

export type ChartSlice = { label: string; value: number; hint?: string };

function formatCompact(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${abs.toFixed(0)}`;
}

export function DonutChart({
  slices,
  centerLabel,
  centerValue,
}: {
  slices: ChartSlice[];
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const size = 180;
  const stroke = 28;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;

  if (total <= 0) {
    return <EmptyChart message="No data for this period yet" />;
  }

  let offset = 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative shrink-0">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
          {slices.map((slice, i) => {
            const len = (Math.max(0, slice.value) / total) * c;
            const el = (
              <circle
                key={slice.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={CHART_COLORS[i % CHART_COLORS.length]}
                strokeWidth={stroke}
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        {(centerLabel || centerValue) && (
          <div className="absolute inset-0 flex rotate-0 flex-col items-center justify-center text-center">
            {centerValue && <p className="text-xl font-semibold tabular-nums">{centerValue}</p>}
            {centerLabel && <p className="text-xs text-muted-foreground">{centerLabel}</p>}
          </div>
        )}
      </div>
      <ul className="w-full space-y-2">
        {slices.map((slice, i) => (
          <li key={slice.label} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: CHART_COLORS[i % CHART_COLORS.length] }}
              />
              <span className="truncate">{slice.label}</span>
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {slice.hint ?? `${slice.value}${total ? ` · ${Math.round((slice.value / total) * 100)}%` : ""}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BarChart({
  slices,
  unit,
  emptyMessage = "No data yet",
}: {
  slices: ChartSlice[];
  unit?: string;
  emptyMessage?: string;
}) {
  const max = Math.max(...slices.map((s) => Math.abs(s.value)), 0);
  if (!slices.length || max <= 0) {
    return <EmptyChart message={emptyMessage} />;
  }

  return (
    <ul className="space-y-3">
      {slices.map((slice, i) => {
        const pct = (Math.abs(slice.value) / max) * 100;
        return (
          <li key={slice.label}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate font-medium">{slice.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {slice.hint ?? `${formatCompact(slice.value)}${unit ? ` ${unit}` : ""}`}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${pct}%`,
                  background: CHART_COLORS[i % CHART_COLORS.length],
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ColumnChart({ slices, unit }: { slices: ChartSlice[]; unit?: string }) {
  const max = Math.max(...slices.map((s) => Math.abs(s.value)), 0);
  if (!slices.length || max <= 0) {
    return <EmptyChart message="No statement totals yet" />;
  }

  return (
    <div>
      <div className="flex h-44 items-end gap-3">
        {slices.map((slice, i) => {
          const h = Math.max(6, (Math.abs(slice.value) / max) * 100);
          return (
            <div key={slice.label} className="flex min-w-0 flex-1 flex-col items-center gap-2">
              <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
                {formatCompact(slice.value)}
              </span>
              <div className="flex h-36 w-full items-end justify-center">
                <div
                  className="w-full max-w-12 rounded-t-md"
                  style={{
                    height: `${h}%`,
                    background: CHART_COLORS[i % CHART_COLORS.length],
                  }}
                  title={`${slice.label}: ${formatCompact(slice.value)}${unit ? ` ${unit}` : ""}`}
                />
              </div>
              <span className="w-full truncate text-center text-xs font-medium">{slice.label}</span>
            </div>
          );
        })}
      </div>
      {unit && <p className="mt-3 text-center text-xs text-muted-foreground">Amounts in {unit}</p>}
    </div>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-40 items-center justify-center rounded-xl border border-dashed bg-muted/30 px-4 text-center text-sm text-muted-foreground">
      {message}
    </div>
  );
}
