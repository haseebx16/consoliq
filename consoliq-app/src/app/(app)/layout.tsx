import { requirePage, type CurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { AppSidebar, type NavItem } from "@/components/app-sidebar";

const NAV: (NavItem & { show: (c: CurrentUser) => boolean })[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", section: "Overview", show: () => true },
  {
    href: "/close",
    label: "Group close",
    icon: "close",
    section: "Close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/trial-balances",
    label: "Trial balances",
    icon: "trialBalances",
    section: "Close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/review",
    label: "Review & approve",
    icon: "review",
    section: "Close",
    show: (c) => can(c.role, "tb.review") || can(c.role, "journal.review") || can(c.role, "ai.review"),
  },
  {
    href: "/intercompany",
    label: "Intercompany",
    icon: "intercompany",
    section: "Close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/consolidation",
    label: "Consolidation",
    icon: "consolidation",
    section: "Close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/journals",
    label: "Group journals",
    icon: "journals",
    section: "Close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/reports",
    label: "Reports",
    icon: "reports",
    section: "Close",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/ai-notes",
    label: "AI variance notes",
    icon: "aiNotes",
    section: "Close",
    show: (c) => can(c.role, "reports.view"),
  },
  { href: "/fx", label: "FX rates", icon: "fx", section: "Close", show: (c) => can(c.role, "reports.view") },
  { href: "/entities", label: "Group structure", icon: "entities", section: "Setup", show: () => true },
  {
    href: "/accounts",
    label: "Chart of accounts",
    icon: "accounts",
    section: "Setup",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/data-pipeline",
    label: "Data pipeline",
    icon: "pipeline",
    section: "Setup",
    show: (c) => can(c.role, "reports.view"),
  },
  { href: "/periods", label: "Periods", icon: "periods", section: "Setup", show: () => true },
  {
    href: "/users",
    label: "Users & roles",
    icon: "users",
    section: "Administration",
    show: (c) => can(c.role, "users.manage"),
  },
  {
    href: "/integrations",
    label: "Integrations & API",
    icon: "integrations",
    section: "Administration",
    show: (c) => can(c.role, "users.manage"),
  },
  {
    href: "/audit",
    label: "Audit log",
    icon: "audit",
    section: "Administration",
    show: (c) => can(c.role, "audit.view"),
  },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const current = await requirePage();
  const items: NavItem[] = NAV.filter((n) => n.show(current)).map(({ href, label, icon, section }) => ({
    href,
    label,
    icon,
    section,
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
    </div>
  );
}
