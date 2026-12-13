import { redirect } from "next/navigation";
import { requirePage } from "@/lib/session";

export default async function NewJournalRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePage("journal.create");
  const { period } = await searchParams;
  if (typeof period !== "string") redirect("/journals");
  redirect(`/journals?period=${period}&new=1`);
}
