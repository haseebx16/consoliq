"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Building2,
  ArrowLeftRight,
  ClipboardCheck,
  Coins,
  FileBarChart2,
  FileSpreadsheet,
  GitMerge,
  LayoutDashboard,
  LogOut,
  NotebookPen,
  Plug,
  ScrollText,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useT } from "@/i18n/provider";
import { authClient } from "@/lib/auth-client";
import type { Role } from "@/db/schema";

const ICONS = {
  dashboard: LayoutDashboard,
  entities: Building2,
  accounts: BookOpen,
  pipeline: Workflow,
  trialBalances: FileSpreadsheet,
  review: ClipboardCheck,
  intercompany: ArrowLeftRight,
  consolidation: GitMerge,
  journals: NotebookPen,
  reports: FileBarChart2,
  fx: Coins,
  users: Users,
  integrations: Plug,
  audit: ScrollText,
} satisfies Record<string, LucideIcon>;

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  section: string;
  badge?: number;
};

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function AppSidebar({
  items,
  user,
  orgName,
}: {
  items: NavItem[];
  user: { name: string; email: string; role: Role };
  orgName: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { t, locale } = useT();
  const sections = [...new Set(items.map((i) => i.section))];

  async function signOut() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="px-5 pt-5 pb-4">
        <Brand inverted />
        <div className="mt-4 rounded-lg border border-sidebar-border bg-sidebar-accent/60 px-3 py-2">
          <p className="text-[10px] font-medium tracking-wider text-sidebar-foreground/50 uppercase">{t("nav.group")}</p>
          <p className="truncate text-sm font-medium text-sidebar-accent-foreground">{orgName}</p>
        </div>
      </div>

      <nav className="scrollbar-sidebar flex-1 space-y-5 overflow-y-auto px-3 py-1">
        {sections.map((section) => (
          <div key={section}>
            <p className={`px-3 pb-2 text-[10px] font-semibold text-sidebar-foreground/40 ${locale === "ar" ? "" : "tracking-wider uppercase"}`}>
              {section}
            </p>
            <div className="space-y-0.5">
              {items
                .filter((i) => i.section === section)
                .map((item) => {
                  const Icon = ICONS[item.icon];
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const badge = item.badge && item.badge > 0 ? item.badge : 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`group relative flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-colors ${
                        active
                          ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                          : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                      }`}
                    >
                      {active && (
                        <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-sidebar-primary" />
                      )}
                      <Icon className={`size-4 shrink-0 ${active ? "text-sidebar-primary" : ""}`} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {badge > 0 && (
                        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-secondary px-1.5 text-[10px] font-semibold text-secondary-foreground">
                          {badge > 99 ? "99+" : badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-3 space-y-2">
        <LanguageSwitcher inverted />
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground">
            {initials(user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-sidebar-accent-foreground">{user.name}</p>
            <p className="truncate text-xs text-sidebar-foreground/60">{t(`roles.${user.role}`)}</p>
          </div>
          <button
            onClick={signOut}
            title={t("nav.signOut")}
            className="rounded-md p-2 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
