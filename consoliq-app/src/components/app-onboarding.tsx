import { getOnboardingState } from "@/lib/onboarding";
import { Onboarding } from "@/components/onboarding";

/** Corner onboarding on every app page (full takeover stays on the dashboard only). */
export async function AppOnboarding({
  orgId,
  presentationCurrency,
}: {
  orgId: string;
  presentationCurrency: string;
}) {
  const state = await getOnboardingState(orgId, presentationCurrency);
  if (state.mode === "full") return null;
  return <Onboarding state={state} />;
}
