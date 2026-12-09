import { redirect } from "next/navigation";

export default async function AccountMappingRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const period = typeof params.period === "string" ? params.period : null;
  redirect(period ? `/accounts?period=${period}` : "/accounts");
}
