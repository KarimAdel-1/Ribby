import { sql } from "@forge/sql";

/**
 * The one door to Forge SQL. Everything else talks to this small interface, so the data layer can be
 * tested against a local SQL engine (test/helpers/sqlite-db.ts) without a Forge site.
 *
 * Forge SQL is MySQL-compatible (TiDB) with these rules that shape our SQL:
 *  - one statement per call, no foreign keys, no transactions API;
 *  - dates come back as strings, so we store ISO-8601 text instead of DATETIME;
 *  - upserts are written as UPDATE then INSERT (see `upsert`), which works on every engine.
 */
export type Row = Record<string, unknown>;

export interface Db {
  query<T = Row>(statement: string, params?: readonly unknown[]): Promise<T[]>;
  exec(statement: string, params?: readonly unknown[]): Promise<{ affectedRows: number }>;
}

export const forgeDb: Db = {
  async query<T = Row>(statement: string, params: readonly unknown[] = []) {
    const prepared = sql.prepare<T>(statement);
    const { rows } = await (params.length ? prepared.bindParams(...params) : prepared).execute();
    return rows as T[];
  },
  async exec(statement, params = []) {
    const prepared = sql.prepare(statement);
    const { rows } = await (params.length ? prepared.bindParams(...params) : prepared).execute();
    return {
      affectedRows: Number((rows as { affectedRows?: number } | undefined)?.affectedRows ?? 0),
    };
  },
};

let current: Db = forgeDb;
export const db = (): Db => current;
/** Tests only. */
export function useDb(next: Db) {
  current = next;
}

const ident = /^[a-z_][a-z0-9_]*$/;
const safe = (name: string) => {
  if (!ident.test(name)) throw new Error(`Unsafe SQL identifier: ${name}`);
  return name;
};

/** Insert a row, or update it when a row with the same key columns exists. */
export async function upsert(
  table: string,
  key: Record<string, unknown>,
  values: Record<string, unknown>,
  d: Db = db(),
) {
  const keyCols = Object.keys(key).map(safe);
  const valCols = Object.keys(values).map(safe);
  const where = keyCols.map((c) => `${c} = ?`).join(" AND ");
  if (valCols.length) {
    const set = valCols.map((c) => `${c} = ?`).join(", ");
    const res = await d.exec(`UPDATE ${safe(table)} SET ${set} WHERE ${where}`, [
      ...Object.values(values),
      ...Object.values(key),
    ]);
    // MySQL reports 0 affected rows when the new values equal the old ones, so check existence.
    if (res.affectedRows > 0) return;
    const exists = await d.query(
      `SELECT 1 AS one FROM ${safe(table)} WHERE ${where}`,
      Object.values(key),
    );
    if (exists.length) return;
  }
  const cols = [...keyCols, ...valCols];
  await d.exec(
    `INSERT INTO ${safe(table)} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    [...Object.values(key), ...Object.values(values)],
  );
}

export const json = <T>(text: unknown, fallback: T): T => {
  if (typeof text !== "string" || !text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
};
export const now = () => new Date().toISOString();
