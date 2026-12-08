import { ArrowLeftRight, FileCheck2, Landmark, Layers, Lock, Network, ShieldCheck, Upload } from "lucide-react";
import { Brand } from "@/components/brand";

const STEPS = [
  { icon: Upload, label: "Collect" },
  { icon: Layers, label: "Map" },
  { icon: Landmark, label: "Translate" },
  { icon: ArrowLeftRight, label: "Intercompany" },
  { icon: Network, label: "Eliminate" },
  { icon: FileCheck2, label: "Adjust" },
  { icon: Lock, label: "Approve" },
  { icon: ShieldCheck, label: "Report" },
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen flex-1 lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-sidebar p-12 text-sidebar-foreground lg:flex lg:flex-col">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-40 size-[32rem] rounded-full bg-sidebar-primary/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-48 -left-32 size-[28rem] rounded-full bg-chart-3/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:44px_44px]"
        />

        <Brand inverted className="relative" />

        <div className="relative mt-auto max-w-lg">
          <p className="text-sm font-medium tracking-wide text-sidebar-primary uppercase">Group close, audit-ready</p>
          <h1 className="mt-3 text-4xl leading-tight font-semibold text-white">
            Every group figure traced back to the entry that produced it.
          </h1>
          <p className="mt-4 text-base text-sidebar-foreground/80">
            Financial consolidation for multi-entity groups reporting under IFRS as endorsed in KSA, presented in SAR.
          </p>

          <div className="mt-10 grid grid-cols-4 gap-3">
            {STEPS.map((s, i) => (
              <div
                key={s.label}
                className="rounded-xl border border-white/10 bg-white/5 p-3 backdrop-blur-sm"
              >
                <div className="flex items-center justify-between">
                  <s.icon className="size-4 text-sidebar-primary" />
                  <span className="text-[10px] font-medium text-sidebar-foreground/50">0{i + 1}</span>
                </div>
                <p className="mt-3 text-xs font-medium text-white">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative mt-12 flex flex-wrap gap-x-6 gap-y-2 text-xs text-sidebar-foreground/60">
          <span>SAR presentation currency</span>
          <span>Append-only audit trail</span>
          <span>Role-based access</span>
        </div>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <Brand className="mb-10 lg:hidden" />
          {children}
        </div>
      </section>
    </main>
  );
}
