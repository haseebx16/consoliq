import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { journals } from "@/db/schema";
import { requirePage } from "@/lib/session";

export default async function JournalDetailRedirect({ params }: { params: Promise<{ id: string }> }) {
  const current = await requirePage("reports.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [row] = await db
    .select({ periodId: journals.periodId })
    .from(journals)
    .where(and(eq(journals.id, id), eq(journals.orgId, current.orgId)));
  if (!row) notFound();
  redirect(`/journals?period=${row.periodId}&id=${id}`);
}
