import { requirePage, type CurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { AppSidebar, type NavItem } from "@/components/app-sidebar";

const NAV: (NavItem & { show: (c: CurrentUser) => boolean })[] = [
  // Overview
  { href: "/dashboard", label: "Home", icon: "dashboard", section: "Overview", show: () => true },
  {
    href: "/close",
    label: "Close dashboard",
    icon: "close",
    section: "Overview",
    show: (c) => can(c.role, "reports.view"),
  },

  // Setup & data
  {
    href: "/data-pipeline",
    label: "Data pipeline",
    icon: "pipeline",
    section: "Setup & data",
    show: (c) => can(c.role, "reports.view"),
  },
  { href: "/entities", label: "Entities & ownership", icon: "entities", section: "Setup & data", show: () => true },
  {
    href: "/trial-balances",
    label: "Trial balances",
    icon: "trialBalances",
    section: "Setup & data",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/accounts",
    label: "Account mapping",
    icon: "accounts",
    section: "Setup & data",
    show: (c) => can(c.role, "reports.view"),
  },
  { href: "/periods", label: "Periods", icon: "periods", section: "Setup & data", show: () => true },

  // Close process
  {
    href: "/fx",
    label: "Currency translation",
    icon: "fx",
    section: "Close process",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/intercompany",
    label: "Intercompany",
    icon: "intercompany",
    section: "Close process",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/journals",
    label: "Adjustments",
    icon: "journals",
    section: "Close process",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/review",
    label: "Review & approval",
    icon: "review",
    section: "Close process",
    show: (c) => can(c.role, "tb.review") || can(c.role, "journal.review") || can(c.role, "ai.review"),
  },

  // Output
  {
    href: "/consolidation",
    label: "Consolidation report",
    icon: "consolidation",
    section: "Output",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/reports",
    label: "Financial statements",
    icon: "reports",
    section: "Output",
    show: (c) => can(c.role, "reports.view"),
  },
  {
    href: "/ai-notes",
    label: "AI variance notes",
    icon: "aiNotes",
    section: "Output",
    show: (c) => can(c.role, "reports.view"),
  },

  // Governance
  {
    href: "/users",
    label: "Users & roles",
    icon: "users",
    section: "Governance",
    show: (c) => can(c.role, "users.manage"),
  },
  {
    href: "/integrations",
    label: "Integrations & API",
    icon: "integrations",
    section: "Governance",
    show: (c) => can(c.role, "users.manage"),
  },
  {
    href: "/audit",
    label: "Security & audit",
    icon: "audit",
    section: "Governance",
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
