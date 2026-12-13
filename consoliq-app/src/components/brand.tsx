import Image from "next/image";

export function Brand({
  className = "",
  inverted: _inverted = false,
}: {
  className?: string;
  /** Kept for call sites; logo asset is used on light and dark surfaces. */
  inverted?: boolean;
}) {
  return (
    <div className={`flex items-center ${className}`}>
      <Image
        src="/logo.png"
        alt="ConsoliQ"
        width={200}
        height={56}
        className="h-9 w-auto rounded-md object-contain"
        priority
      />
    </div>
  );
}
