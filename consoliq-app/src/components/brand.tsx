import Image from "next/image";
import { cn } from "@/lib/utils";

const SIZES = {
  md: { className: "h-9", width: 200, height: 56 },
  lg: { className: "h-14", width: 280, height: 80 },
} as const;

export function Brand({
  className = "",
  inverted: _inverted = false,
  size = "md",
}: {
  className?: string;
  /** Kept for call sites; logo asset is used on light and dark surfaces. */
  inverted?: boolean;
  size?: keyof typeof SIZES;
}) {
  const s = SIZES[size];
  return (
    <div className={cn("flex items-center", className)}>
      <Image
        src="/logo.png"
        alt="ConsoliQ"
        width={s.width}
        height={s.height}
        className={cn(s.className, "w-auto rounded-md object-contain")}
        priority
      />
    </div>
  );
}
