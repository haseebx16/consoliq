import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getCurrentUser } from "@/lib/session";
import { isSetupComplete } from "@/app/setup/actions";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  await connection();
  if (!(await isSetupComplete())) redirect("/setup");
  const jar = await cookies();
  const hasSession =
    jar.has("better-auth.session_token") || jar.has("__Secure-better-auth.session_token");
  if (hasSession && (await getCurrentUser())) redirect("/dashboard");

  return (
    <AuthShell>
      <LoginForm />
    </AuthShell>
  );
}
