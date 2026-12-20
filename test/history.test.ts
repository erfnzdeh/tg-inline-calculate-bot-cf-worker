// The history queries, against a real SQLite database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { forget, HISTORY_LIMIT, recent, remember } from "../src/history.ts";
import { database } from "./sqlite.ts";

/** Makes every Date.now() one second later than the last, unless the test freezes it. */
function clock(t: { mock: typeof import("node:test").mock }, step = 1000) {
  let now = 1_800_000_000_000;
  t.mock.method(Date, "now", () => (now += step));
}
const exprs = async (db: D1Database, user = 1) => (await recent(db, user)).map((e) => e.expr);

test("starts empty", async () => assert.deepEqual(await recent(database().db, 1), []));

test("lists the newest first, with results", async (t) => {
  clock(t);
  const { db } = database();
  await remember(db, 1, "1+1", "2");
  await remember(db, 1, "۲+۲", "۴");
  assert.deepEqual((await recent(db, 1)).map(({ expr, result }) => [expr, result]), [["۲+۲", "۴"], ["1+1", "2"]]);
});

test("keeps only the last ones, in the table too", async (t) => {
  clock(t);
  const { db, sqlite } = database();
  for (let i = 1; i <= HISTORY_LIMIT + 5; i++) await remember(db, 1, `${i}+0`, String(i));
  assert.deepEqual(await exprs(db), Array.from({ length: HISTORY_LIMIT }, (_, i) => `${HISTORY_LIMIT + 5 - i}+0`));
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM history").get()!.n, HISTORY_LIMIT);
});

test("sending the same expression again moves it up and updates its result", async (t) => {
  clock(t);
  const { db } = database();
  await remember(db, 1, "a", "old");
  const { id } = (await recent(db, 1))[0]!;
  await remember(db, 1, "b", "2");
  await remember(db, 1, "a", "new");
  const entries = await recent(db, 1);
  assert.deepEqual(entries.map((e) => [e.expr, e.result]), [["a", "new"], ["b", "2"]]);
  assert.equal(entries[0]!.id, id, "the same row, so its inline result id stays the same");
});

test("repeating one expression never pushes the others out", async (t) => {
  clock(t);
  const { db } = database();
  await remember(db, 1, "first", "1");
  for (let i = 0; i < HISTORY_LIMIT * 3; i++) await remember(db, 1, "again", "2");
  assert.deepEqual(await exprs(db), ["again", "first"]);
});

test("within one millisecond the later insert counts as newer", async (t) => {
  clock(t, 0);
  const { db } = database();
  for (let i = 1; i <= HISTORY_LIMIT + 2; i++) await remember(db, 1, `${i}`, "");
  assert.equal((await exprs(db))[0], `${HISTORY_LIMIT + 2}`);
  assert.equal((await exprs(db)).at(-1), "3");
});

test("people never see or push out each other's history", async (t) => {
  clock(t);
  const { db } = database();
  await remember(db, 2, "mine", "1");
  for (let i = 0; i < HISTORY_LIMIT + 5; i++) await remember(db, 1, `${i}`, "");
  await remember(db, 1, "mine", "other");
  assert.deepEqual((await recent(db, 2)).map((e) => [e.expr, e.result]), [["mine", "1"]]);
  await forget(db, 1);
  assert.deepEqual(await exprs(db, 1), []);
  assert.deepEqual(await exprs(db, 2), ["mine"]);
});

test("stores hostile text and large Telegram ids as they are", async () => {
  const { db } = database();
  const user = 7_999_999_999;
  const text = `'); DROP TABLE history; -- "<b>" \u0000 🙂`;
  await remember(db, user, text, "1");
  assert.equal((await recent(db, user))[0]!.expr, text);
});

test("forgetting an empty history is fine", async () => forget(database().db, 1));
