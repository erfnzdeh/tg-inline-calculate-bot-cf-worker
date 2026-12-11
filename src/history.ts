export type Entry = { id: number; expr: string; result: string };

export const HISTORY_LIMIT = 10;

export async function recent(db: D1Database, userId: number): Promise<Entry[]> {
  const { results } = await db
    .prepare("SELECT id, expr, result FROM history WHERE user_id = ? ORDER BY used_at DESC, id DESC LIMIT ?")
    .bind(userId, HISTORY_LIMIT)
    .all<Entry>();
  return results;
}

export async function remember(db: D1Database, userId: number, expr: string, result: string): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO history (user_id, expr, result, used_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, expr) DO UPDATE SET result = excluded.result, used_at = excluded.used_at`,
      )
      .bind(userId, expr, result, Date.now()),
    db
      .prepare(
        `DELETE FROM history WHERE user_id = ?1 AND id NOT IN
           (SELECT id FROM history WHERE user_id = ?1 ORDER BY used_at DESC, id DESC LIMIT ?2)`,
      )
      .bind(userId, HISTORY_LIMIT),
  ]);
}

export async function forget(db: D1Database, userId: number): Promise<void> {
  await db.prepare("DELETE FROM history WHERE user_id = ?").bind(userId).run();
}
