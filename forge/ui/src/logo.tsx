import type React from "react";
import icon from "./assets/ribby-icon.png";

/** The Ribby mark: the blue frog. */
export function LogoMark({
  className = "w-5",
  pulse = false,
  style,
}: {
  className?: string;
  pulse?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <img
      src={icon}
      alt=""
      aria-hidden
      className={`object-contain ${pulse ? "ribby-pulse " : ""}${className}`.trim()}
      draggable={false}
      style={style}
    />
  );
}

/** The frog hopping, with a short line, for the moments Ribby is working. */
export function LogoLoader({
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
    <span
      role="status"
      className={["inline-flex items-center gap-2.5", className].filter(Boolean).join(" ")}
    >
      <span
        aria-hidden
        className="ribby-hop shrink-0"
        style={{ "--ribby-hop": `${px}px` } as React.CSSProperties}
      >
        <LogoMark className="shrink-0" style={{ width: px, height: px }} />
      </span>
      {label ? (
        <span className="text-[13px] text-muted">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </span>
  );
}
