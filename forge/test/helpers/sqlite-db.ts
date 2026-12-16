import { DatabaseSync } from "node:sqlite";
import type { Db } from "../../src/backend/db";
import { MIGRATIONS } from "../../src/backend/migrations";

/**
 * A local stand-in for Forge SQL so the data layer is tested without a Forge site. SQLite is not
 * MySQL: this checks our logic and our portable SQL, not Forge SQL's own limits or policy rules.
 */
export function sqliteDb(): Db {
  const raw = new DatabaseSync(":memory:");
  for (const m of MIGRATIONS) raw.exec(m.ddl);
  return {
    async query(statement, params = []) {
      return raw.prepare(statement).all(...(params as never[])) as never;
    },
    async exec(statement, params = []) {
      const res = raw.prepare(statement).run(...(params as never[]));
      return { affectedRows: Number(res.changes) };
    },
  };
}
