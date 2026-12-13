import Link from "next/link";
import { cn } from "@/lib/utils";
import { TbStatusBadge } from "./status-badge";

export type CompanyTab = {
  id: string;
  code: string;
  name: string;
  depth: number;
  tbId: string | null;
  status: string | null;
};

export function CompanyTabs({
  periodId,
  companies,
  activeEntityId,
  mode,
}: {
  periodId: string;
  companies: CompanyTab[];
  activeEntityId: string | null;
  mode: "list" | "detail";
}) {
  if (companies.length <= 1) return null;

  function hrefFor(c: CompanyTab) {
    if (mode === "detail" && c.tbId) return `/trial-balances/${c.tbId}`;
    const q = new URLSearchParams({ period: periodId, entity: c.id });
    return `/trial-balances?${q.toString()}`;
  }

  const allHref = `/trial-balances?period=${periodId}`;

  return (
    <div className="mb-6 overflow-x-auto pb-1">
      <div className="inline-flex min-w-full gap-1 rounded-lg border bg-muted/40 p-1 sm:min-w-0">
        {mode === "list" && (
          <TabLink
            href={allHref}
            active={!activeEntityId}
            label="All companies"
            title="Show every entity"
          />
        )}
        {companies.map((c) => (
          <TabLink
            key={c.id}
            href={hrefFor(c)}
            active={activeEntityId === c.id}
            label={c.code}
            title={c.name}
            depth={c.depth}
            status={c.tbId ? c.status : null}
            hasTb={Boolean(c.tbId)}
          />
        ))}
      </div>
    </div>
  );
}

function TabLink({
  href,
  active,
  label,
  title,
  depth = 0,
  status,
  hasTb,
}: {
  href: string;
  active: boolean;
  label: string;
  title: string;
  depth?: number;
  status?: string | null;
  hasTb?: boolean;
}) {
  return (
    <Link
      href={href}
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-background text-foreground shadow-xs"
          : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
      )}
      style={{ marginInlineStart: depth > 0 ? `${depth * 6}px` : undefined }}
    >
      <span className="font-mono text-xs">{label}</span>
      {status != null && hasTb !== false && (
        <span className="scale-90 origin-left">
          <TbStatusBadge status={status} />
        </span>
      )}
      {hasTb === false && <span className="text-[10px] text-muted-foreground">No TB</span>}
    </Link>
  );
}