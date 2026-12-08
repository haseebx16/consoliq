import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { entities, groupAccounts } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { periodLabel } from "@/lib/format";
import { getPeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";
import { JournalForm } from "../journal-form";

export default async function NewJournalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("journal.create");
  const { period: periodId } = await searchParams;
  if (typeof periodId !== "string") redirect("/journals");
  const period = await getPeriod(current.orgId, periodId);
  if (period.status === "locked") redirect(`/journals?period=${periodId}`);

  const [accounts, entityRows] = await Promise.all([
    db
      .select({
        id: groupAccounts.id,
        code: groupAccounts.code,
        name: groupAccounts.name,
        type: groupAccounts.type,
      })
      .from(groupAccounts)
      .where(eq(groupAccounts.orgId, current.orgId))
      .orderBy(asc(groupAccounts.code)),
    db
      .select({ id: entities.id, code: entities.code, name: entities.name })
      .from(entities)
      .where(eq(entities.orgId, current.orgId))
      .orderBy(asc(entities.code)),
  ]);

  return (
    <>
      <Link href={`/journals?period=${periodId}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Journals
      </Link>
      <PageHeader
        eyebrow={periodLabel(period)}
        title="New group journal"
        description="Amounts are in the group presentation currency (SAR). Optional entity tags help with drill-down."
      />
      {accounts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Set up the group chart of accounts before posting journals.{" "}
          <Link href="/accounts" className="text-primary hover:underline">
            Go to chart of accounts
          </Link>
        </p>
      ) : (
        <JournalForm periodId={periodId} accounts={accounts} entities={entityRows} />
      )}
    </>
  );
}
