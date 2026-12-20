import assert from "node:assert/strict";
import { test } from "node:test";
import worker, { type Env } from "../src/index.ts";
import { calculate } from "../src/inline.ts";
import { daysOf, messageKind, queryKind, report, tracker } from "../src/stats.ts";

const from = { id: 42, language_code: "en-US" };
const statement = { bind: () => statement, all: async () => ({ results: [] }), first: async () => ({ total: 12, people: 3 }) };
const db = { prepare: () => statement, batch: async () => [] } as unknown as D1Database;

function setup(data: unknown[][] = []) {
  const points: AnalyticsEngineDataPoint[] = [];
  const queries: AnalyticsSQLQuery[] = [];
  const env = {
    DB: db,
    WEBHOOK_SECRET: "secret",
    BOT_USERNAME: "TestBot",
    ANALYTICS: { writeDataPoint: (p: AnalyticsEngineDataPoint) => points.push(p) },
    ANALYTICS_SQL: { query: async (q: AnalyticsSQLQuery) => ({ data: data[queries.push(q) - 1] ?? [] }) },
  } as unknown as Env;
  const post = (update: object) =>
    worker.fetch(
      new Request("https://x/webhook", {
        method: "POST",
        headers: { "X-Telegram-Bot-Api-Secret-Token": "secret" },
        body: JSON.stringify(update),
      }),
      env,
    );
  return { env, points, queries, post };
}

test("counts each kind of update once, without the expression", async () => {
  const { points, post } = setup();
  const query = (q: string) => post({ inline_query: { id: "1", from, query: q, chat_type: "group" } });
  const answer = (await (await query("1234+1")).json()) as { results: unknown[] };
  assert.equal(answer.results.length, 1);
  await query("");
  await query("secretword+1");
  await post({ chosen_inline_result: { from, query: "1234+1", result_id: "equation" } });
  await post({ chosen_inline_result: { from, query: "", result_id: "history:5" } });
  await post({ message: { chat: { id: 42, type: "private" }, from, text: "/start help" } });
  assert.deepEqual(
    points.map((p) => [p.indexes, p.blobs]),
    [
      [["42"], ["query", "result", "en", "group"]],
      [["42"], ["query", "history", "en", "group"]],
      [["42"], ["query", "Unknown name", "en", "group"]],
      [["42"], ["sent", "new", "en", ""]],
      [["42"], ["sent", "history", "en", ""]],
      [["42"], ["message", "/start", "en", "private"]],
    ],
  );
});

test("counts an update that breaks, and still answers 200", async (t) => {
  t.mock.method(console, "error", () => {});
  const { env, points, post } = setup();
  env.DB = { prepare: () => { throw new Error("down"); } } as unknown as D1Database;
  assert.equal((await post({ inline_query: { id: "1", from, query: "" } })).status, 200);
  assert.deepEqual(points.at(-1)?.blobs?.slice(0, 2), ["error", "query"]);
});

test("details never hold typed text", () => {
  assert.equal(queryKind(calculate("2+3")), "result");
  assert.equal(queryKind(calculate("23")), "number");
  assert.equal(queryKind(calculate("2+")), "Incomplete expression");
  assert.equal(queryKind(calculate('2"')), "Unexpected");
  assert.equal(queryKind(calculate("a".repeat(100))), "Unknown name");
  assert.equal(messageKind("/hello"), "text");
  assert.equal(messageKind(undefined), "text");
});

test("a missing or failing dataset doesn't matter", (t) => {
  t.mock.method(console, "error", () => {});
  tracker(undefined)(from, "sent", "new");
  tracker({ writeDataPoint: () => { throw new Error("no"); } })(from, "sent", "new");
});

test("keeps the number of days in range", () => {
  assert.deepEqual([null, "30", "0", "999", "x"].map(daysOf), [7, 30, 1, 90, 7]);
});

test("/stats needs the key", async () => {
  const { env } = setup();
  const get = (headers: Record<string, string>) => worker.fetch(new Request("https://x/stats", { headers }), env);
  assert.equal((await get({})).status, 403);
  assert.equal((await get({ "x-setup-key": "wrong" })).status, 403);
  assert.equal((await get({ "x-setup-key": "secret" })).status, 200);
});

test("adds up the report", async () => {
  const { env, queries } = setup([
    [{ people: "2" }],
    [{ day: "2026-12-18 00:00:00", people: 2, queries: "9", sent: 3 }],
    [
      { event: "query", detail: "result", n: "6" },
      { event: "query", detail: "Incomplete expression", n: 3 },
      { event: "sent", detail: "new", n: 3 },
    ],
  ]);
  const text = await report(db, env.ANALYTICS_SQL!, 7, Date.parse("2026-12-19T12:00:00Z"));
  assert.deepEqual(queries[0]?.params, { start: "2026-12-12T12:00:00.000Z" });
  assert.equal(
    text,
    `Now
  People with a history: 3 (12 saved calculations)

Last 7 days
  Active people: 2
  Inline queries: 9 (result 6, Incomplete expression 3)
  Calculations sent: 3 (new 3)

By day (UTC)
  2026-12-18  2 active, 9 queries, 3 sent
`,
  );
});

test("saves the same tidy equation that was sent", async () => {
  const { env, post } = setup();
  const saved: unknown[][] = [];
  const spy = { bind: (...args: unknown[]) => (saved.push(args), spy) };
  env.DB = { prepare: () => spy, batch: async () => [] } as unknown as D1Database;
  await post({ chosen_inline_result: { from, query: "((۲*۲)+۴) =", result_id: "equation" } });
  assert.deepEqual(saved[0]?.slice(0, 3), [42, "۲*۲+۴", "۸"]);
});
