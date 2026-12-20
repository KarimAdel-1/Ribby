import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { router } from "@forge/bridge";
import { LogoLoader, LogoMark } from "./logo";
import type { Status } from "../../src/shared/types";

/**
 * Ribby's components for Jira and Confluence, ported from the web app (apps/web/src/components/app/kit.tsx
 * and the review screens): frosted white panels on the warm canvas, ink pill buttons, dotted status
 * pills, outlined rating chips. Flat: borders, no shadows. Keep the markup and class names in step with
 * the web app so both look the same.
 */

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-[24px] border border-line bg-white", className)}>
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    // On narrow screens a wide action (a text button) wraps under the title instead of squeezing it.
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 basis-[180px]">
        <h2 className="m-0 text-[17px] font-medium tracking-[-0.01em] text-ink">{title}</h2>
        {subtitle ? <p className="m-0 mt-0.5 text-[12px] text-subtle">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

type Variant = "primary" | "secondary" | "ghost";
export function Button({
  variant = "secondary",
  busy,
  small,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  busy?: boolean;
  small?: boolean;
}) {
  const look: Record<Variant, string> = {
    primary: "bg-ink text-white hover:bg-ink/85",
    secondary: "border border-line bg-white text-ink hover:bg-surface",
    ghost: "text-accent hover:bg-accent-soft",
  };
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={cx(
        "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-60",
        small ? "h-9 px-3.5 text-[12.5px]" : "h-10 px-4 text-[13px]",
        look[variant],
        className,
      )}
    >
      {busy && <LogoMark pulse className="h-5 w-5" />}
      {children}
    </button>
  );
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full border border-line/70 bg-white/80 px-2.5 py-1 text-[11px] whitespace-nowrap text-muted",
        className,
      )}
    >
      {children}
    </span>
  );
}

const TONES = {
  green: "bg-[#dfe9fb] text-[#0b3a8c] [--dot:#0b3a8c]",
  amber: "bg-[#eef4fd] text-[#1868db] [--dot:#4688ec]",
  red: "bg-[#fdecea] text-[#b42318] [--dot:#e2483d]",
  violet: "bg-[#e3ebf8] text-[#0b3a8c] [--dot:#1868db]",
  blue: "bg-[#e9f0ff] text-[#1d4fb8] [--dot:#3b6fe0]",
  pink: "bg-[#eceef2] text-[#2a2f3a] [--dot:#676b74]",
  grey: "bg-[#f1f1ee] text-[#545862] [--dot:#9a9ca3]",
} as const;
export type Tone = keyof typeof TONES;

export function Pill({
  tone = "grey",
  dot = true,
  children,
  className,
}: {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-[var(--dot)]" /> : null}
      {children}
    </span>
  );
}

const STATUS: Record<Status, { label: string; tone: Tone }> = {
  none: { label: "Not started", tone: "grey" },
  queued: { label: "Queued", tone: "blue" },
  running: { label: "Working", tone: "blue" },
  ready: { label: "Ready", tone: "green" },
  failed: { label: "Failed", tone: "red" },
};
export function StatusPill({ status }: { status: Status }) {
  const s = STATUS[status] ?? STATUS.none;
  return <Pill tone={s.tone}>{s.label}</Pill>;
}
export function ReportPill({ status }: { status: "none" | "draft" | "approved" }) {
  if (status === "approved") return <Pill tone="green">Approved</Pill>;
  if (status === "draft")
    return (
      <Pill tone="violet" dot={false}>
        In review
      </Pill>
    );
  return (
    <Pill tone="grey" dot={false}>
      No report
    </Pill>
  );
}
/** One colour for every score: Ribby shows a score, it never grades the person. */
export const scoreTone = (_v: number): Tone => "blue";

/** Small circular score (the web app's ScoreRing). `null` shows a dashed empty ring. */
export function ScoreRing({
  value,
  size = 52,
  stroke = 5,
}: {
  value: number | null;
  size?: number;
  stroke?: number;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tone =
    value === null ? "#c9c9c4" : "#1868db"; // one colour: Ribby shows a score, it never grades the person
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#ecece8"
          strokeWidth={stroke}
          strokeDasharray={value === null ? "3 4" : undefined}
        />
        {value !== null ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={tone}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - value / 100)}
            style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(0.22,1,0.36,1)" }}
          />
        ) : null}
      </svg>
      <span
        className="relative font-medium tabular-nums"
        style={{ fontSize: Math.round(size * 0.27) }}
      >
        {value ?? "—"}
      </span>
    </span>
  );
}

/** The web app's Avatar (marketing/animated/kit.tsx): a warm gradient picked from the name. */
const AVATAR_TONES = [
  "from-[#e9f2fe] to-[#cfe1fd] text-[#0b3a8c]",
  "from-[#cfe1fd] to-[#8fb8f6] text-[#09326c]",
  "from-[#eceef2] to-[#d3d8e1] text-[#2a2f3a]",
  "from-[#dbe7fb] to-[#a9c6ee] text-[#0b3a8c]",
  "from-[#0b3a8c] to-[#1868db] text-white",
];

export function Avatar({ name, size = 48 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  const tone = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length;
  return (
    <span
      className={cx(
        "flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold",
        AVATAR_TONES[tone],
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {initials}
    </span>
  );
}

export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cx("m-0 text-[12.5px] text-muted", className)}>{children}</p>
);

/** The web app's dashed empty/placeholder box. */
export function Placeholder({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-4 py-3 text-[13px] text-subtle">
      {children}
    </div>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
  children?: ReactNode;
}) {
  const bg = {
    info: "bg-accent-soft text-accent-strong",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
  }[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cx("rounded-2xl px-4 py-3 text-[12.5px]", bg)}
    >
      {title && <p className="m-0 mb-1 text-[13px] font-medium">{title}</p>}
      <div className="grid gap-1">{children}</div>
    </div>
  );
}
export const ErrorNotice = ({ error }: { error: string }) => (
  <Notice tone="danger" title="Ribby couldn't do that">
    <span>{error}</span>
  </Notice>
);

export function Loading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center py-10">
      <LogoLoader label={label} />
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Panel className="p-8 text-center">
      <LogoMark className="mx-auto mb-3 h-12 w-12" />
      <p className="m-0 text-[15px] font-medium">{title}</p>
      {children && (
        <p className="mx-auto mt-1 mb-0 max-w-md text-[12.5px] text-subtle">{children}</p>
      )}
    </Panel>
  );
}

const field =
  "w-full rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink placeholder:text-subtle disabled:opacity-60";
export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[12px] font-medium text-ink">
      {children}
    </label>
  );
}
export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(field, "h-10", props.className)} />;
}
export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(field, "min-h-32 resize-y", props.className)} />;
}
export function Select({
  options,
  placeholder,
  value,
  onChange,
  id,
  disabled,
}: {
  options: { label: string; value: string }[];
  placeholder?: string;
  value?: string;
  onChange: (v: string) => void;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <div className="relative">
      <select
        id={id}
        disabled={disabled}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className={cx(
          field,
          "h-10 cursor-pointer appearance-none pr-9 transition-colors hover:border-ink/30 focus:border-accent focus:outline-none",
        )}
      >
        <option value="">{placeholder ?? "Choose…"}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-subtle"
        fill="none"
      >
        <path
          d="M6 9l6 6 6-6"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/** Rows on a white card, hairline separators; scrolls sideways on narrow panels. */
export function Table({
  head,
  rows,
  empty,
}: {
  head: ReactNode[];
  rows: { key: string; cells: ReactNode[] }[];
  empty?: ReactNode;
}) {
  if (!rows.length && empty) return <Placeholder>{empty}</Placeholder>;
  return (
    <div className="overflow-x-auto rounded-[20px] bg-white/85">
      <table className="w-full border-collapse text-left text-[12.5px]">
        <thead>
          <tr className="text-[11.5px] text-subtle">
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-line/70 align-top">
              {r.cells.map((c, i) => (
                <td key={i} className="px-4 py-3">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A thin ink bar with a label row, as in the web app's score panel. */
export function ScoreBar({
  label,
  weight,
  points,
}: {
  label: string;
  weight?: number | string;
  points: number | null;
}) {
  return (
    <li className="list-none">
      <div className="mb-1.5 flex justify-between gap-3 text-[12.5px]">
        <span className="truncate">
          {label}
          {weight !== undefined && <span className="text-subtle"> · {weight}</span>}
        </span>
        <span className="text-subtle tabular-nums">{points ?? "—"}</span>
      </div>
      <span className="block h-1.5 overflow-hidden rounded-full bg-ink/[0.07]">
        <span
          className="block h-full rounded-full bg-ink"
          style={{ width: `${points ?? 0}%`, transition: "width 0.6s cubic-bezier(0.22,1,0.36,1)" }}
        />
      </span>
    </li>
  );
}

/** "What a good answer includes": a soft collapsible row. */
export function Disclosure({
  label,
  children,
  onToggle,
}: {
  label: string;
  children: ReactNode;
  onToggle?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="rounded-xl bg-surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
          onToggle?.(!open);
        }}
        className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-[12.5px] font-medium"
      >
        {label}
        <svg
          viewBox="0 0 16 16"
          className={cx("size-3.5 text-subtle transition-transform", open && "rotate-180")}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div id={id} className="grid gap-2 px-3 pb-3">
          {children}
        </div>
      )}
    </div>
  );
}

/** Pill-shaped tabs, like the web app's nav: the active one is a white pill. */
export function Tabs({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: string; label: ReactNode; content: ReactNode }[];
  /** Controlled: the panel moves the person to the tab that fits the stage. */
  value?: string;
  onChange?: (id: string) => void;
}) {
  const base = useId();
  const wanted = new URLSearchParams(location.search).get("tab"); // lets the preview open a tab directly
  const [own, setOwn] = useState(tabs.find((t) => t.id === wanted)?.id ?? tabs[0]?.id);
  const active = value ?? own;
  const setActive = (id: string) => {
    setOwn(id);
    onChange?.(id);
  };
  return (
    <div className="grid gap-4">
      <div
        role="tablist"
        className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-ink/[0.04] p-1"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`${base}-${t.id}`}
            aria-selected={active === t.id}
            aria-controls={`${base}-p-${t.id}`}
            onClick={() => setActive(t.id)}
            className={cx(
              "h-8 cursor-pointer rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-colors",
              active === t.id ? "bg-white text-ink" : "text-subtle hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`${base}-p-${t.id}`}
          aria-labelledby={`${base}-${t.id}`}
          hidden={active !== t.id}
          className="grid gap-4"
        >
          {active === t.id && t.content}
        </div>
      ))}
    </div>
  );
}

export function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 flex items-center gap-2 px-1 text-[11.5px] text-subtle">
      <LogoMark className="h-5 w-5 shrink-0" />
      {children}
    </p>
  );
}

export function Link({ href, children }: { href: string; children: ReactNode }) {
  // Custom UI runs in a sandboxed iframe: the host page opens links (router.open), not the iframe.
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        void router.open(href).catch(() => window.open(href, "_blank", "noopener"));
      }}
      className="cursor-pointer font-medium text-accent hover:text-accent-strong hover:underline"
    >
      {children}
    </a>
  );
}

