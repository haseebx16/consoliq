import { requirePage, type CurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { AppSidebar, type NavItem } from "@/components/app-sidebar";
import { AppOnboarding } from "@/components/app-onboarding";
import { getNavBadges } from "@/lib/nav-badges";
import { getT } from "@/i18n/get-locale";

const NAV: (Omit<NavItem, "label" | "section" | "badge"> & { labelKey: string; sectionKey: string; show: (c: CurrentUser) => boolean })[] = [
  { href: "/dashboard", labelKey: "nav.home", icon: "dashboard", sectionKey: "nav.overview", show: () => true },
  {
    href: "/data-pipeline",
    labelKey: "nav.pipeline",
    icon: "pipeline",
    sectionKey: "nav.setup",
    show: (c) => can(c.role, "reports.view"),
  },
  { href: "/entities", labelKey: "nav.entities", icon: "entities", sectionKey: "nav.setup", show: () => true },
  {
    href: "/trial-balances",
    labelKey: "nav.trialBalances",
    icon: "trialBalances",
    sectionKey: "nav.setup",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/accounts",
    labelKey: "nav.accounts",
    icon: "accounts",
    sectionKey: "nav.setup",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/fx",
    labelKey: "nav.fx",
    icon: "fx",
    sectionKey: "nav.close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/intercompany",
    labelKey: "nav.intercompany",
    icon: "intercompany",
    sectionKey: "nav.close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/journals",
    labelKey: "nav.journals",
    icon: "journals",
    sectionKey: "nav.close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/review",
    labelKey: "nav.review",
    icon: "review",
    sectionKey: "nav.close",
    show: (c) => can(c.role, "tb.review") || can(c.role, "journal.review"),
  },
  {
    href: "/consolidation",
    labelKey: "nav.consolidation",
    icon: "consolidation",
    sectionKey: "nav.output",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/reports",
    labelKey: "nav.reports",
    icon: "reports",
    sectionKey: "nav.output",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/users",
    labelKey: "nav.users",
    icon: "users",
    sectionKey: "nav.governance",
    show: (c) => can(c.role, "users.manage"),
  },
  {
    href: "/integrations",
    labelKey: "nav.integrations",
    icon: "integrations",
    sectionKey: "nav.governance",
    show: (c) => can(c.role, "users.manage"),
  },
  {
    href: "/audit",
    labelKey: "nav.audit",
    icon: "audit",
    sectionKey: "nav.governance",
    show: (c) => can(c.role, "audit.view"),
  },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const current = await requirePage();
  const { t } = await getT();
  const badges = await getNavBadges(current);
  const items: NavItem[] = NAV.filter((n) => n.show(current)).map(({ href, labelKey, icon, sectionKey }) => ({
    href,
    label: t(labelKey),
    icon,
    section: t(sectionKey),
    badge: badges[href] ?? 0,
  }));

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        items={items}
        user={{ name: current.name, email: current.email, role: current.role }}
        orgName={current.orgName}
      />
      <main className="min-w-0 flex-1 overflow-x-auto">
        <div className="mx-auto max-w-7xl p-6 lg:p-10">{children}</div>
      </main>
      <AppOnboarding orgId={current.orgId} presentationCurrency={current.presentationCurrency} />
    </div>
  );
}
