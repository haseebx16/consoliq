export function Brand({ className = "", inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div
        className={`flex size-9 items-center justify-center rounded-xl text-base font-bold shadow-sm ${
          inverted ? "bg-sidebar-primary text-sidebar-primary-foreground" : "bg-primary text-primary-foreground"
        }`}
      >
        Q
      </div>
      <span className="text-xl font-semibold tracking-tight">
        Consoli<span className={inverted ? "text-sidebar-primary" : "text-primary"}>Q</span>
      </span>
    </div>
  );
}
