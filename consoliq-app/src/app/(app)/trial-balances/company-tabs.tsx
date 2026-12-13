import Link from "next/link";
import { cn } from "@/lib/utils";
import { TbStatusBadge } from "./status-badge";

export type CompanyTab = {
  id: string;
  code: string;
  name: string;
  depth: number;
  tbId: string | null;
  status: "draft" | "submitted" | "approved" | "rejected" | null;
};

export function CompanyTabs({
  periodId,
  companies,
  activeEntityId,
}: {
  periodId: string;
  companies: CompanyTab[];
  activeEntityId: string | null;
}) {
  if (!companies.length) return null;

  return (
    <div className="mb-6 overflow-x-auto pb-1">
      <div className="inline-flex min-w-full gap-1 rounded-lg border bg-muted/40 p-1 sm:min-w-0">
        {companies.map((c) => (
          <Link
            key={c.id}
            href={`/trial-balances?period=${periodId}&entity=${c.id}`}
            title={c.name}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              activeEntityId === c.id
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
            )}
          >
            <span className="font-mono text-xs">{c.code}</span>
            {c.tbId ? (
              <span className="origin-left scale-90">
                <TbStatusBadge status={c.status} />
              </span>
            ) : (
              <span className="text-[10px] text-muted-foreground">No TB</span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}