import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Every /api/atlassian/v1 handler is built with withAtlassian, so none can skip the Forge token
 * check, provisioning, the permission check or validation (the bridge's route-coverage.test.ts).
 */

const ROOT = fileURLToPath(new URL("../src/app/api/atlassian/v1", import.meta.url));
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const ALLOWED_OTHER_EXPORTS = new Set(["dynamic", "runtime", "maxDuration"]);

async function routes(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((e) => {
      const p = join(dir, e.name);
      if (e.isDirectory()) return routes(p);
      return Promise.resolve(/^route\.(ts|tsx|js)$/.test(e.name) ? [p] : []);
    }),
  );
  return nested.flat();
}

describe("atlassian route coverage", () => {
  it("has every endpoint of the contract", async () => {
    const found = (await routes(ROOT)).map((f) => relative(ROOT, f).replaceAll("\\", "/")).sort();
    expect(found).toEqual(
      [
        "candidates/[issueId]/assessment/ratings/[ratingId]/route.ts",
        "candidates/[issueId]/assessment/ratings/accept-all/route.ts",
        "candidates/[issueId]/assessment/route.ts",
        "candidates/[issueId]/brief/route.ts",
        "candidates/[issueId]/interviews/route.ts",
        "candidates/[issueId]/live/route.ts",
        "candidates/[issueId]/prepare/route.ts",
        "candidates/[issueId]/report/approve/route.ts",
        "candidates/[issueId]/report/route.ts",
        "candidates/[issueId]/stage/route.ts",
        "candidates/sync/route.ts",
        "install/route.ts",
        "roles/[pageId]/compare/route.ts",
        "roles/[pageId]/pipeline/route.ts",
        "roles/[pageId]/route.ts",
        "roles/[pageId]/rubric/publish/route.ts",
        "roles/[pageId]/team-context/route.ts",
        "roles/sync/route.ts",
      ].sort(),
    );
  });

  it("lets the app (no user principal) call only candidate sync and the stage relay", async () => {
    const withApp: string[] = [];
    for (const file of await routes(ROOT)) {
      if (/allowApp\s*:\s*true/.test(await readFile(file, "utf8")))
        withApp.push(relative(ROOT, file).replaceAll("\\", "/"));
    }
    expect(withApp.sort()).toEqual(
      ["candidates/[issueId]/stage/route.ts", "candidates/sync/route.ts"].sort(),
    );
  });

  it("builds every exported handler with withAtlassian", async () => {
    const problems: string[] = [];
    for (const file of await routes(ROOT)) {
      const name = relative(ROOT, file);
      const src = await readFile(file, "utf8");
      if (
        /export\s+(async\s+)?function\b|export\s+default\b|export\s+class\b|export\s*\{|export\s*\*/.test(
          src,
        )
      ) {
        problems.push(`${name}: only \`export const X = withAtlassian(...)\` is allowed`);
      }
      for (const m of src.matchAll(/export\s+(?:const|let|var)\s+(\w+)\s*=\s*([^;\n]*)/g)) {
        const [, exported, init] = m;
        if (METHODS.includes(exported!)) {
          if (!/^withAtlassian\(/.test(init!.trim()))
            problems.push(`${name}: ${exported} is not withAtlassian(...)`);
        } else if (!ALLOWED_OTHER_EXPORTS.has(exported!)) {
          problems.push(`${name}: unexpected export ${exported}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
