import { useState, type ReactNode } from "react";
import { cx } from "../kit";
import { Icon, type IconName } from "../icons";
import { A } from "./route";
import { askRibby } from "./Shell";
import { RoundLink } from "./layout";

/**
 * The web app's dashboard widgets (apps/web/src/components/app/widgets.tsx, ask-copilot.tsx and
 * marketing/animated/kit.tsx Avatar), drawn the same way. Motion is CSS here; the look is the same.
 */

// ── Panel shell used by the widgets ─────────────────────────────────────────────────────────

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={cx(
        "rounded-[24px] border border-white/90 bg-white/70 p-5 backdrop-blur-xl",
        className,
      )}
    >
      {children}
    </section>
  );
}

function Header({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="m-0 text-[17px] font-medium tracking-[-0.01em] text-ink">{title}</h2>
        {subtitle ? <p className="m-0 mt-0.5 text-[12px] text-subtle">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

function MoreButton({ label }: { label: string }) {
  return (
    <span
      title={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line/70 bg-white text-ink"
    >
      <Icon name="more" className="h-4 w-4" />
    </span>
  );
}

// ── Ask Ribby (the web app's Ask Copilot card; it opens the Rovo agent) ─────────────────────

const CHIPS: { icon: IconName; label: string; prompt: string }[] = [
  {
    icon: "search",
    label: "Find candidates",
    prompt: "Which candidates are waiting on me, and for what?",
  },
  { icon: "roles", label: "My pipeline", prompt: "Summarise my hiring pipeline by role and step." },
  {
    icon: "reports",
    label: "Who's waiting",
    prompt: "Which reports still need a person to confirm the ratings?",
  },
];

export function AskCopilot({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const [q, setQ] = useState("");
  return (
    <section
      aria-label="Ask Ribby"
      className={cx(
        "relative isolate flex flex-col overflow-hidden rounded-[24px] border border-white/90 bg-white/60 p-5 backdrop-blur-xl",
        compact ? "lg:min-h-[300px]" : "lg:min-h-[420px]",
        className,
      )}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        {/* Blue palette (as on the web landing page's dashboard preview). */}
        <div className="animate-aurora-drift absolute top-[18%] -left-[20%] h-[78%] w-[110%] rounded-full bg-[radial-gradient(closest-side,rgb(138_193_252/0.75),rgb(70_136_236/0.42)_55%,transparent)] blur-2xl" />
        <div className="animate-aurora-drift-slow absolute top-[2%] -right-[30%] h-[70%] w-[80%] rounded-full bg-[radial-gradient(closest-side,rgb(129_173_248/0.5),transparent)] blur-2xl" />
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="bg-aurora flex h-10 w-10 items-center justify-center rounded-full text-white">
            <Icon name="spark" className="h-[18px] w-[18px]" />
          </span>
          <span className="text-[14px] font-medium">Ask Ribby</span>
        </div>
        <button
          type="button"
          onClick={() => void askRibby()}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-0 bg-white/80 text-ink hover:bg-white"
        >
          <Icon name="arrowUpRight" className="h-4 w-4" />
          <span className="sr-only">Open Ask Ribby</span>
        </button>
      </div>

      <p className="m-0 mt-auto pt-6 text-[20px] leading-[1.3] font-light tracking-[-0.02em] text-ink lg:pt-10 lg:text-[22px]">
        Ready to prepare your next <span className="font-medium">interview</span> or revisit your
        pipeline?
      </p>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {CHIPS.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => void askRibby(c.prompt)}
            className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white bg-white/60 px-2.5 py-1.5 text-[11.5px] text-muted transition-colors hover:bg-white hover:text-ink"
          >
            <Icon name={c.icon} className="h-3.5 w-3.5" />
            {c.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askRibby(q.trim() || undefined);
          setQ("");
        }}
        className="mt-5 flex items-center gap-2"
      >
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-white/90 px-4">
          <Icon name="plus" className="h-4 w-4 shrink-0 text-ink" />
          <span className="sr-only">Ask anything</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ask me anything…"
            className="min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none placeholder:text-subtle sm:text-[13px]"
          />
        </label>
        <button
          type="submit"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-accent-soft text-accent hover:bg-[#dbe9fd]"
        >
          <Icon name={q ? "arrowRight" : "mic"} className="h-[18px] w-[18px]" />
          <span className="sr-only">Ask</span>
        </button>
      </form>
    </section>
  );
}

// ── Schedule (week strip, kind tabs, time list) ─────────────────────────────────────────────

export type ScheduleEntry = {
  id: string;
  startsAt: string;
  kind: string;
  title: string;
  to: string;
};

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function ScheduleWidget({ entries, kinds }: { entries: ScheduleEntry[]; kinds: string[] }) {
  const now = new Date();
  const days = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getTime() + (i - 2) * 86_400_000);
    return {
      offset: i - 2,
      key: dayKey(d),
      weekday: d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 1),
      date: d.getDate(),
    };
  });
  const items = entries.map((e) => {
    const d = new Date(e.startsAt);
    return {
      ...e,
      key: dayKey(d),
      time: d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
    };
  });
  const [day, setDay] = useState(0);
  const [kind, setKind] = useState<string | null>(null);
  const keyOf = (offset: number) => days.find((d) => d.offset === offset)?.key;
  const list = items
    .filter((i) => i.key === keyOf(day) && (!kind || i.kind === kind))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const nextDay = days.find(
    (d) => d.offset > day && items.some((i) => i.key === d.key && (!kind || i.kind === kind)),
  );

  return (
    <Card>
      <Header title="Schedule" action={<RoundLink to="/interviews" label="Open interviews" />} />
      <div className="mt-5 grid grid-cols-6 gap-1 text-center">
        {days.map((d) => {
          const active = d.offset === day;
          const has = items.some((i) => i.key === d.key);
          return (
            <button
              key={d.offset}
              type="button"
              onClick={() => setDay(d.offset)}
              aria-pressed={active}
              className={cx(
                "relative mx-auto flex w-full max-w-[56px] cursor-pointer flex-col items-center gap-1.5 rounded-full border-0 py-2.5 text-[11px] transition-colors",
                active ? "bg-ink text-white" : "bg-transparent text-subtle hover:text-ink",
              )}
            >
              <span>{d.weekday}</span>
              <span
                className={cx(
                  "text-[17px] leading-none tabular-nums",
                  active ? "font-medium" : "text-ink",
                )}
              >
                {d.date}
              </span>
              <span
                className={cx(
                  "h-1 w-1 rounded-full",
                  has ? (active ? "bg-accent" : "bg-ink/30") : "bg-transparent",
                )}
              />
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex min-w-0 flex-wrap gap-x-4 gap-y-1 border-b border-line text-[12.5px]">
        {[null, ...kinds].map((k) => (
          <button
            key={k ?? "all"}
            type="button"
            onClick={() => setKind(k)}
            className={cx(
              "-mb-px cursor-pointer border-0 border-b-2 border-solid bg-transparent px-0 pb-2 whitespace-nowrap transition-colors",
              kind === k ? "border-ink text-ink" : "border-transparent text-subtle hover:text-ink",
            )}
          >
            {k ?? "All"}
          </button>
        ))}
      </div>

      <ul className="m-0 mt-2 min-h-[132px] list-none p-0">
        {list.length === 0 ? (
          <li className="flex flex-col items-center gap-3 py-6 text-center">
            <span
              aria-hidden
              className="grid h-10 w-10 place-items-center rounded-full bg-ink/[0.04] text-subtle"
            >
              <Icon name="calendar" className="h-4 w-4" />
            </span>
            <span className="text-[12.5px] text-muted">Nothing scheduled.</span>
            {nextDay ? (
              <button
                type="button"
                onClick={() => setDay(nextDay.offset)}
                className="cursor-pointer rounded-full border border-line/70 bg-white px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-surface"
              >
                Next: {nextDay.weekday} {nextDay.date}
              </button>
            ) : null}
          </li>
        ) : (
          list.map((i) => (
            <li key={i.id}>
              <A
                to={i.to}
                className="flex items-center gap-4 rounded-2xl px-2 py-3 text-[13px] text-ink no-underline hover:bg-white"
              >
                <span className="min-w-11 shrink-0 whitespace-nowrap text-muted tabular-nums">
                  {i.time}
                </span>
                <span className="h-5 w-px bg-line" />
                <span className="min-w-0 flex-1 truncate">{i.title}</span>
              </A>
            </li>
          ))
        )}
      </ul>
    </Card>
  );
}

// ── Pipeline mix (coloured segment bar with a legend) ───────────────────────────────────────

export function PipelineMix({
  title,
  items,
}: {
  title: string;
  items: { label: string; value: number; tone: string }[];
}) {
  const total = items.reduce((a, i) => a + i.value, 0);
  return (
    <Card>
      <Header title={title} action={<MoreButton label={title} />} />
      <div className="mt-6 flex gap-1.5">
        {items
          .filter((i) => i.value > 0)
          .map((i) => (
            <span
              key={i.label}
              className={cx("block h-3 rounded-full", i.tone)}
              style={{ flexGrow: i.value }}
            />
          ))}
        {total === 0 ? <span className="block h-3 flex-1 rounded-full bg-ink/[0.05]" /> : null}
      </div>
      <ul className="m-0 mt-6 grid list-none gap-3 p-0">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-2.5 text-[13px]">
            <span className={cx("h-2.5 w-6 rounded-full", i.tone)} />
            <span className="flex-1 text-ink">{i.label}</span>
            <span className="text-muted tabular-nums">
              {total ? Math.round((i.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── Gauge ───────────────────────────────────────────────────────────────────────────────────

export function GaugeCard({
  title,
  subtitle,
  value,
  label,
  to,
  legend,
}: {
  title: string;
  subtitle?: string;
  value: number;
  label: string;
  to?: string;
  legend?: { label: string; value: string; tone: string }[];
}) {
  const pct = Math.max(0, Math.min(1, value / 100));
  const d = "M 16 104 A 88 88 0 0 1 192 104";
  return (
    <Card>
      <Header
        title={title}
        subtitle={subtitle}
        action={to ? <RoundLink to={to} label={title} /> : <MoreButton label={title} />}
      />
      <div className="mt-6">
        <div className="relative mx-auto w-full max-w-[260px]">
          <svg viewBox="0 0 208 112" className="w-full overflow-visible">
            <path d={d} fill="none" stroke="#e4e4df" strokeWidth="5" strokeLinecap="round" />
            {pct > 0 ? (
              <path
                d={d}
                fill="none"
                stroke="#0d0d10"
                strokeWidth="13"
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray={`${pct} 1`}
              />
            ) : (
              <circle cx="16" cy="104" r="6.5" fill="#0d0d10" />
            )}
          </svg>
          <div className="absolute inset-x-0 bottom-0 text-center">
            <p className="m-0 text-[40px] leading-none font-light tracking-[-0.04em]">
              {Math.round(value)}
            </p>
            <p className="m-0 mt-1.5 text-[12px] text-subtle">{label}</p>
          </div>
        </div>
      </div>
      {legend?.length ? (
        <ul className="m-0 mt-6 grid list-none grid-cols-[minmax(0,1fr)] gap-2.5 p-0">
          {legend.map((l) => (
            <li key={l.label} className="flex items-center gap-2.5 text-[12.5px]">
              <span className={cx("h-2 w-6 shrink-0 rounded-full", l.tone)} />
              <span className="min-w-0 flex-1 truncate text-muted">{l.label}</span>
              <span className="font-medium tabular-nums">{l.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
