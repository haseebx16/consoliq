import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { isSetupComplete } from "./actions";
import { SetupForm } from "./setup-form";

export default async function SetupPage() {
  await connection();
  if (await isSetupComplete()) redirect("/login");

  return (
    <AuthShell>
      <SetupForm />
    </AuthShell>
  );
}
