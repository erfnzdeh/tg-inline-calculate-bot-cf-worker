// The small part of D1 the bot uses, on a real in-memory SQLite with the real migrations.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export function database() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = `${import.meta.dirname}/../migrations`;
  for (const file of readdirSync(dir).sort()) sqlite.exec(readFileSync(`${dir}/${file}`, "utf8"));

  const prepare = (sql: string, args: SQLInputValue[] = []) => ({
    bind: (...values: SQLInputValue[]) => prepare(sql, values),
    all: async () => ({ results: sqlite.prepare(sql).all(...args).map((row) => ({ ...row })) }),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    run: async () => void sqlite.prepare(sql).run(...args),
  });
  const batch = async (statements: { run: () => Promise<void> }[]) => {
    // D1 runs a batch as one transaction.
    sqlite.exec("BEGIN");
    try {
      for (const s of statements) await s.run();
      sqlite.exec("COMMIT");
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
    return [];
  };
  return { db: { prepare, batch } as unknown as D1Database, sqlite };
}
