import { Queue, type AsyncEvent } from "@forge/events";
import { migrationRunner } from "@forge/sql";
import { MIGRATIONS } from "./migrations";
import { setScheduler, type Job } from "./jobs";

const MIGRATION_QUEUE = "ribby-migrations";
const JOB_QUEUE = "ribby-jobs";

/** Jobs go on a Forge queue; the consumer function may run up to 15 minutes. */
setScheduler(async (job) => {
  await new Queue({ key: JOB_QUEUE }).push({ body: job });
});

/** Fires on install and on a major upgrade; the consumer applies pending schema migrations. */
export async function enqueueMigration() {
  await new Queue({ key: MIGRATION_QUEUE }).push({
    body: { requestedAt: new Date().toISOString() },
  });
}

export async function applyMigrations() {
  let runner = migrationRunner;
  for (const m of MIGRATIONS) runner = runner.enqueue(m.name, m.ddl);
  return runner.run();
}

/** True when every migration has run. Cheap, so resolvers can check before they query. */
export async function schemaIsCurrent() {
  const done = new Set((await migrationRunner.list()).map((m) => m.name));
  return MIGRATIONS.every((m) => done.has(m.name));
}

/**
 * Make sure the schema exists before the first query. The install/upgrade trigger normally does this,
 * but a missed event must never leave the app without tables, so every entry point checks once per
 * warm function instance (a cheap read), and migrates inline if anything is missing.
 */
let schemaReady: Promise<void> | undefined;
export function ensureSchema(): Promise<void> {
  schemaReady ??= (async () => {
    if (!(await schemaIsCurrent())) await applyMigrations();
  })().catch((e) => {
    schemaReady = undefined;
    throw e;
  });
  return schemaReady;
}

export async function runMigration(_event: AsyncEvent) {
  await applyMigrations();
}

export async function onJob(event: AsyncEvent) {
  await ensureSchema();
  const { runJob } = await import("./pipeline");
  await runJob(event.body as unknown as Job);
}
