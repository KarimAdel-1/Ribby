import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { view } from "@forge/bridge";
import { cx } from "../kit";

/**
 * In-app routing for the Ribby page in Jira. The path lives in Jira's own URL (view.createHistory),
 * so the browser's back button and shared links work: /jira/apps/<app>/<env>/candidates/HIRE-12.
 * The preview (no Jira around it) falls back to an in-memory history.
 */
type Nav = { path: string; go: (to: string) => void };
const Ctx = createContext<Nav>({ path: "/", go: () => {} });

type Hist = {
  location: { pathname: string };
  push: (p: string) => void;
  listen: (
    fn: (u: { location: { pathname: string } } | { pathname: string }) => void,
  ) => () => void;
};

export function RouterProvider({ children }: { children: ReactNode }) {
  const [hist, setHist] = useState<Hist>();
  const [path, setPath] = useState("/");
  useEffect(() => {
    let stop = () => {};
    view
      .createHistory()
      .then((h) => {
        const hh = h as unknown as Hist;
        setHist(hh);
        setPath(hh.location.pathname || "/");
        stop = hh.listen((u) => setPath(("location" in u ? u.location : u).pathname || "/"));
      })
      .catch(() => setPath(new URLSearchParams(location.search).get("path") ?? "/"));
    return () => stop();
  }, []);
  const go = (to: string) => {
    if (hist) hist.push(to);
    else setPath(to);
    document.getElementById("main")?.scrollIntoView?.({ block: "start" });
  };
  return <Ctx.Provider value={{ path, go }}>{children}</Ctx.Provider>;
}

export const useRoute = () => useContext(Ctx);

/** An in-app link: a real anchor for keyboards and screen readers, routed without reloading. */
export function A({
  to,
  children,
  className,
  title,
}: {
  to: string;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  const { go } = useRoute();
  return (
    <a
      href={to}
      title={title}
      onClick={(e) => {
        e.preventDefault();
        go(to);
      }}
      className={cx("cursor-pointer", className)}
    >
      {children}
    </a>
  );
}

/** The Ribby page's address in Jira, from a module's context (for the issue panel's "Open in Ribby"). */
export function appUrl(site: string, localId: string | undefined, path: string) {
  const m = /extension\/([0-9a-f-]+)\/([0-9a-f-]+)\//.exec(localId ?? "");
  return m ? `${site}/jira/apps/${m[1]}/${m[2]}${path}` : `${site}/jira/apps`;
}
