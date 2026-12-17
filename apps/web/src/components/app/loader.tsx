import type React from "react";
import Image from "next/image";
import brandMark from "@/assets/ribby-mark-128.png";
import { cx } from "@/components/ui";

/** The Ribby frog hopping, with a short line, for the moments the AI is working. */
export function Loader({
  label,
  className,
  size = "md",
}: {
  label?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const px = size === "sm" ? 24 : size === "lg" ? 56 : 36;
  return (
    <span role="status" className={cx("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden
        className="ribby-hop shrink-0"
        style={{ "--ribby-hop": `${px}px` } as React.CSSProperties}
      >
        <Image src={brandMark} alt="" width={px} height={px} className="object-contain" />
      </span>
      {label ? (
        <span className="text-[13px] text-muted">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </span>
  );
}
