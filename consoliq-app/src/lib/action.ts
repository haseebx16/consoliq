import "server-only";
import { z } from "zod";
import { AuthError } from "@/lib/session";

export type ActionResult<T = void> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

export class UserError extends Error {}

/** Converts thrown errors into a result the client can show, without leaking internals. */
export async function runAction<T>(fn: () => Promise<T>, message?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data, message };
  } catch (err) {
    if (err instanceof AuthError || err instanceof UserError) return { ok: false, error: err.message };
    if (err instanceof z.ZodError) {
      return { ok: false, error: err.issues.map((i) => i.message).join(", ") };
    }
    const pgCode = (err as { code?: string; cause?: { code?: string } })?.cause?.code ?? (err as { code?: string })?.code;
    if (pgCode === "23505") return { ok: false, error: "A record with this code already exists." };
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
