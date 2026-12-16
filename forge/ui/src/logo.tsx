import icon from "./assets/ribby-icon.png";

/** The Ribby mark (the aurora R). Replaces the old pixel bat everywhere, including every loader. */
export function LogoMark({
  className = "w-5",
  pulse = false,
}: {
  className?: string;
  pulse?: boolean;
}) {
  return (
    <img
      src={icon}
      alt=""
      aria-hidden
      className={`${pulse ? "ribby-pulse " : ""}${className}`.trim()}
      draggable={false}
    />
  );
}

/** The mark, gently pulsing, with a short line, for the moments Ribby is working. */
export function LogoLoader({
  label,
  className,
  size = "md",
}: {
  label?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const w = size === "sm" ? "w-6" : size === "lg" ? "w-14" : "w-9";
  return (
    <span
      role="status"
      className={["inline-flex items-center gap-2.5", className].filter(Boolean).join(" ")}
    >
      <LogoMark pulse className={`${w} shrink-0`} />
      {label ? (
        <span className="text-[13px] text-muted">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </span>
  );
}
