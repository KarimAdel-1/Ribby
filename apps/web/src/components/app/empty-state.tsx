import type { ReactNode } from "react";
import { LogoMark } from "../logo";
import { cx } from "../ui";

/**
 * An empty list: the Ribby mark, one line that says what's (not) here and what to do next, and
 * an optional action. The same empty state as Ribby in Jira.
 */
export function EmptyState({
  children,
  action,
  className,
  compact = false,
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center gap-3 text-center text-[13px] text-subtle",
        compact ? "py-5" : "py-10",
        className,
      )}
    >
      <LogoMark className={compact ? "h-9 w-9" : "h-12 w-12"} />
      <div className="max-w-xs leading-relaxed">{children}</div>
      {action}
    </div>
  );
}
