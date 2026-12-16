import type { Brief } from "./types";

type Locator = { kind: "jira" | "confluence"; id: string };

/** Only known content routes on the installation's own origin can be verified. */
export function teamSourceLocator(sourceUrl: string | undefined, site: string): Locator | null {
  if (!sourceUrl) return null;
  try {
    const url = new URL(sourceUrl);
    if (url.origin !== new URL(site).origin || url.username || url.password) return null;
    const jira = /^\/browse\/([A-Z][A-Z0-9_]*-\d+)\/?$/.exec(url.pathname)?.[1];
    if (jira) return { kind: "jira", id: jira };
    const page =
      /\/pages\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1] ??
      (/\/pages\/viewpage\.action$/.test(url.pathname) ? url.searchParams.get("pageId") : null);
    return page && /^\d+$/.test(page) ? { kind: "confluence", id: page } : null;
  } catch {
    return null;
  }
}

/** A restricted cited source can be described by the question itself, so leave out the whole item. */
export async function visiblePlan(
  plan: Brief["plan"],
  site: string,
  check: (source: Locator) => Promise<boolean>,
): Promise<Brief["plan"]> {
  const checked = new Map<string, Promise<boolean>>();
  function canRead(url: string | undefined) {
    const source = teamSourceLocator(url, site);
    if (!source) return Promise.resolve(false);
    const key = `${source.kind}:${source.id}`;
    let access = checked.get(key);
    if (!access) {
      access = check(source).catch(() => false);
      checked.set(key, access);
    }
    return access;
  }
  const visible = await Promise.all(
    plan.items.map(async (item) => {
      const cited = await Promise.all(
        item.sources
          .filter((source) => source.kind === "team")
          .map((source) => canRead(source.url)),
      );
      if (cited.includes(false)) return null;
      const related = await Promise.all(
        (item.relatedSources ?? []).map(async (source) =>
          (await canRead(source.url)) ? source : null,
        ),
      );
      return { ...item, relatedSources: related.filter((source) => source !== null) };
    }),
  );
  const items = visible.filter((item) => item !== null);
  const proposed = plan.proposal;
  const proposal =
    proposed &&
    items.some((item) => item.id === proposed.itemId) &&
    proposed.sources.length &&
    (await Promise.all(proposed.sources.map((source) => canRead(source.url)))).every(Boolean)
      ? proposed
      : undefined;
  return {
    ...plan,
    items,
    unavailableSources: (plan.unavailableSources ?? 0) + plan.items.length - items.length,
    proposal,
  };
}
