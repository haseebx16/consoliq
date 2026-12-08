"use server";

import { runAction, type ActionResult } from "@/lib/action";
import { verifyAuditChain } from "@/lib/audit";
import { requireAction } from "@/lib/session";

export async function verifyChain(): Promise<ActionResult<{ valid: boolean; checked: number; brokenAtId?: number }>> {
  return runAction(async () => {
    const current = await requireAction("audit.view");
    return verifyAuditChain(current.orgId);
  });
}
