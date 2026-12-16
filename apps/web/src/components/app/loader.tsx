import Image from "next/image";
import brandMark from "@/assets/ribby-mark-128.png";
import { cx } from "@/components/ui";

/** The Ribby mark, gently pulsing, with a short line, for the moments the AI is working. */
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
      <Image
        src={brandMark}
        alt=""
        width={px}
        height={px}
        className="ribby-pulse shrink-0 object-contain"
      />
      {label ? (
        <span className="text-[13px] text-muted">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </span>
  );
}
