import type { ReactNode } from "react";
import { rovo } from "@forge/bridge";
import { cx } from "../kit";
import { Icon, type IconName } from "../icons";
import { LogoMark } from "../logo";
import { A, useRoute } from "./route";
import { Initials } from "./layout";

/**
 * The web app's frame (apps/web/src/components/app/app-shell.tsx) inside Jira: logo left, round icon
 * navigation in the middle, today's date and the primary action on the right. One app, one place.
 */
export const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: "/", label: "Dashboard", icon: "home" },
  { to: "/candidates", label: "Candidates", icon: "candidates" },
  { to: "/roles", label: "Roles", icon: "roles" },
  { to: "/interviews", label: "Interviews", icon: "interviews" },
  { to: "/reports", label: "Reports", icon: "reports" },
  { to: "/questions", label: "Question bank", icon: "quote" },
];

function Nav() {
  const { path } = useRoute();
  return (
    <ul className="m-0 flex list-none items-center gap-1.5 p-0 sm:gap-2">
      {NAV.map((item) => {
        const active = item.to === "/" ? path === "/" || path === "" : path.startsWith(item.to);
        return (
          <li key={item.to}>
            <A
              to={item.to}
              title={item.label}
              className={cx(
                "group relative flex h-11 items-center justify-center rounded-full no-underline transition-colors",
                active ? "px-4 text-ink" : "w-11 text-muted hover:text-ink",
              )}
            >
              <span
                aria-hidden
                className={cx(
                  "absolute inset-0 rounded-full border",
                  active
                    ? "border-white bg-white"
                    : "border-white/80 bg-white/55 transition-colors group-hover:bg-white",
                )}
              />
              <span className="relative flex items-center gap-2">
                <Icon name={item.icon} className="h-[18px] w-[18px]" />
                <span
                  className={cx("text-[13px] font-medium", active ? "hidden md:inline" : "sr-only")}
                >
                  {item.label}
                </span>
              </span>
            </A>
          </li>
        );
      })}
    </ul>
  );
}

function Today() {
  const now = new Date();
  return (
    <div className="hidden items-center gap-2 xl:flex" aria-label={now.toDateString()}>
      <span className="text-[30px] leading-none font-light tracking-[-0.04em]">
        {now.getDate()}
      </span>
      <span className="text-[11px] leading-tight text-muted">
        {now.toLocaleDateString(undefined, { weekday: "short" })},
        <br />
        {now.toLocaleDateString(undefined, { month: "long" })}
      </span>
    </div>
  );
}

/**
 * The web app's phone navigation (apps/web/src/components/app/mobile-tab-bar.tsx): a floating
 * frosted bar at thumb reach, labelled tabs, Copilot raised in the centre (here it opens Ask Ribby
 * in Rovo). Roles lives on the Dashboard on phones, as in the web app.
 */
function MobileTabBar() {
  const { path } = useRoute();
  const tabs = (items: typeof NAV) =>
    items.map((t) => {
      const active = t.to === "/" ? path === "/" || path === "" : path.startsWith(t.to);
      return (
        <A
          key={t.to}
          to={t.to}
          className={cx(
            "relative flex flex-col items-center justify-center gap-1 text-[10.5px] no-underline transition-colors",
            active ? "font-medium text-ink" : "text-subtle",
          )}
        >
          <span className="relative flex h-8 w-12 items-center justify-center">
            {active ? <span className="absolute inset-0 rounded-full bg-ink" /> : null}
            <Icon
              name={t.icon}
              className={cx("relative h-[18px] w-[18px]", active ? "text-white" : "")}
            />
          </span>
          {t.label === "Dashboard" ? "Home" : t.label}
        </A>
      );
    });
  const by = (to: string) => NAV.filter((n) => n.to === to);
  return (
    <nav
      aria-label="Ribby"
      className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 md:hidden"
    >
      <div className="grid h-[68px] grid-cols-5 rounded-[28px] border border-white bg-white/85 px-1 backdrop-blur-xl">
        {tabs([...by("/"), ...by("/candidates")])}
        <button
          type="button"
          onClick={() => void askRibby()}
          className="flex cursor-pointer flex-col items-center justify-end gap-1 border-0 bg-transparent pb-2 text-[10.5px] font-medium text-accent-strong"
        >
          <span className="-mt-6 flex h-[52px] w-[52px] items-center justify-center rounded-full border-4 border-canvas bg-aurora text-white">
            <Icon name="spark" className="h-5 w-5" />
          </span>
          Copilot
        </button>
        {tabs([...by("/interviews"), ...by("/reports")])}
      </div>
    </nav>
  );
}

export const askRibby = (prompt?: string) =>
  rovo
    .open({
      type: "forge",
      agentKey: "ribby-hiring-copilot",
      agentName: "Ribby Hiring Copilot",
      prompt,
    })
    .catch(() => {});

export function Shell({ children, name }: { children: ReactNode; name?: string }) {
  return (
    <div className="relative isolate min-h-dvh bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas">
        <div className="mx-auto flex h-16 max-w-[1560px] items-center gap-3 px-4 sm:px-6 md:h-[76px]">
          <A
            to="/"
            className="flex shrink-0 items-center gap-2 text-ink no-underline"
            title="Ribby"
          >
            <LogoMark className="h-8 w-8" />
            <span className="text-[17px] font-semibold tracking-[-0.035em] md:hidden lg:inline">
              Ribby
            </span>
          </A>
          <nav
            aria-label="Ribby"
            className="mx-auto hidden min-w-0 overflow-x-auto [scrollbar-width:none] md:block"
          >
            <Nav />
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3 md:ml-0">
            <Today />
            <A
              to="/candidates/new"
              className="hidden h-10 items-center gap-2 rounded-full bg-ink pr-2 pl-4 md:flex text-[13px] font-medium text-white no-underline transition-colors hover:bg-[#26262c]"
            >
              Add candidate
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20">
                <Icon name="plus" className="h-3.5 w-3.5" />
              </span>
            </A>
            <button
              type="button"
              onClick={() => void askRibby()}
              title="Ask Ribby"
              className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white bg-white/80 text-ink hover:bg-white"
            >
              <Icon name="spark" className="h-[18px] w-[18px]" />
              <span className="sr-only">Ask Ribby</span>
            </button>
            {name ? <Initials name={name} size={40} /> : null}
          </div>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto max-w-[1560px] px-4 pt-3 pb-[calc(104px+env(safe-area-inset-bottom))] sm:px-6 md:pt-4 md:pb-10"
      >
        {children}
      </main>
      <MobileTabBar />
    </div>
  );
}
