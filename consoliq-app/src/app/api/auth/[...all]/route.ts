import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

const handler = toNextJsHandler(auth);

export const GET = handler.GET;

// Accounts are only created by the setup flow or by an admin, never by public sign-up.
export async function POST(request: Request) {
  if (new URL(request.url).pathname.startsWith("/api/auth/sign-up")) {
    return Response.json({ message: "Sign-up is disabled" }, { status: 403 });
  }
  return handler.POST(request);
}
