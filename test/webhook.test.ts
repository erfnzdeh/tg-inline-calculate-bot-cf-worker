// The whole Worker: requests in, Telegram API calls out, with a real SQLite database.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import worker, { type Env } from "../src/index.ts";
import { calculate, escapeHtml, showHistory } from "../src/inline.ts";
import { database } from "./sqlite.ts";

const from = { id: 42, language_code: "fa" };

function bot(overrides: Partial<Record<keyof Env, unknown>> = {}) {
  const points: string[][] = [];
  const env = {
    DB: database().db,
    WEBHOOK_SECRET: "secret",
    BOT_USERNAME: "Test<Bot>",
    ANALYTICS: { writeDataPoint: (p: { blobs: string[] }) => points.push(p.blobs) },
    ...overrides,
  } as unknown as Env;
  const request = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://x${path}`, init), env);
  const raw = (body: string, secret = "secret") =>
    request("/webhook", { method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": secret }, body });
  const send = async (update: object): Promise<any> => {
    const res = await raw(JSON.stringify(update));
    assert.equal(res.status, 200);
    const text = await res.text();
    return text === "ok" ? null : JSON.parse(text);
  };
  return {
    points, request, raw, send,
    query: (query: string, user = from) => send({ inline_query: { id: "q1", from: user, query } }),
    choose: (query: string, result_id = "equation", user = from) => send({ chosen_inline_result: { from: user, query, result_id } }),
    say: (text: string | undefined, extra: object = {}) =>
      send({ message: { chat: { id: 5, type: "private" }, from, text, ...extra } }),
  };
}
const sent = (answer: any): string[] => answer.results.map((r: any) => r.input_message_content.message_text);

describe("access", () => {
  test("the home page says it is running", async () => {
    const res = await bot().request("/");
    assert.deepEqual([res.status, await res.text()], [200, "MATHxxxxxBOT is running."]);
  });
  for (const [path, method] of [["/nope", "GET"], ["/webhook", "GET"], ["/webhook/", "POST"], ["/stats", "POST"], ["/.dev.vars", "GET"]] as const) {
    test(`${method} ${path} is not found`, async () => assert.equal((await bot().request(path, { method })).status, 404));
  }
  test("the webhook needs the right secret", async () => {
    for (const secret of ["", "wrong", "secret2", "SECRET"]) assert.equal((await bot().raw("{}", secret)).status, 403);
    assert.equal((await bot().request("/webhook", { method: "POST", body: "{}" })).status, 403);
  });
  test("a Worker without a secret lets nobody in", async () => {
    const open = bot({ WEBHOOK_SECRET: "" });
    assert.equal((await open.raw("{}", "")).status, 403);
    assert.equal((await open.request("/stats", { headers: { "x-setup-key": "" } })).status, 403);
  });
  test("/stats says when it has no data source, and hides failures", async (t) => {
    t.mock.method(console, "error", () => {});
    const headers = { "x-setup-key": "secret" };
    assert.equal((await bot().request("/stats", { headers })).status, 501);
    const broken = { query: async () => { throw new Error("token abc123"); } };
    const res = await bot({ ANALYTICS_SQL: broken }).request("/stats", { headers });
    assert.equal(res.status, 502);
    assert.doesNotMatch(await res.text(), /abc123/);
  });
});

describe("broken updates are answered with 200, so Telegram stops resending them", () => {
  for (const body of ["", "not json", "[]", "{}", '{"update_id":1}', '{"edited_message":{}}', '{"message":{"chat":{"type":"private"}}}']) {
    test(JSON.stringify(body), async (t) => {
      t.mock.method(console, "error", () => {});
      assert.equal((await bot().raw(body)).status, 200);
    });
  }
  test("a chosen result that no longer calculates is not saved", async (t) => {
    t.mock.method(console, "error", () => {});
    const b = bot();
    await b.choose("2+");
    assert.deepEqual(b.points.at(-1)?.slice(0, 2), ["error", "sent"]);
    assert.deepEqual((await b.query("")).results, []);
  });
});

describe("inline queries", () => {
  test("a calculation is one cacheable article", async () => {
    assert.deepEqual(await bot().query("((2*2)+4)"), {
      method: "answerInlineQuery",
      inline_query_id: "q1",
      cache_time: 86400,
      results: [{
        type: "article", id: "equation", title: "= 8", description: 'Send "2*2+4 = 8"',
        input_message_content: { message_text: "2*2+4 = <b>8</b>", parse_mode: "HTML" },
      }],
    });
  });
  test("the query is never shared between people when it shows a history", async () => {
    const answer = await bot().query("   ");
    assert.deepEqual([answer.cache_time, answer.is_personal, answer.results], [0, true, []]);
  });
  for (const [input, expected] of [
    ["2*(3+4", "2*(3+4) = <b>14</b>"], ["1/0+", null], ["42", null], ["((42))", null], ["۴۲", null], ["-(42)", "-42 = <b>-42</b>"],
    ["(۲+۳)×(۴)", "(۲+۳)×۴ = <b>۲۰</b>"], ["2+2===", "2+2 = <b>4</b>"], ["171!", "171! = <b>∞</b>"], ["1e-20*(1)", "1e-20*1 = <b>1 × 10^-20</b>"],
  ] as const) {
    test(`${input} sends ${expected ?? "nothing"}`, async () => assert.deepEqual(sent(await bot().query(input)), expected ? [expected] : []));
  }
  test("errors fit Telegram's limits and have a working help button", () => {
    for (const query of ["1/0", "foo(", "z".repeat(250), "1+".repeat(200), "(".repeat(150), "\"", "🙂", "tan(90°)"]) {
      const { results, button } = calculate(query);
      assert.deepEqual(results, []);
      assert.ok(button!.text.length >= 1 && button!.text.length <= 64, button!.text);
      assert.match(button!.start_parameter, /^[A-Za-z0-9_-]{1,64}$/);
    }
  });
});

describe("history, end to end", () => {
  test("sent calculations come back tidy, newest first, without duplicates", async (t) => {
    let now = 1e12;
    t.mock.method(Date, "now", () => ++now);
    const b = bot();
    for (const q of ["((1+1))", "(۲*۲)+۴", "1+1", "(1+1) ="]) await b.choose(q);
    assert.deepEqual(sent(await b.query("")), ["1+1 = <b>2</b>", "۲*۲+۴ = <b>۸</b>"]);
  });
  test("what is saved is exactly what was sent", async () => {
    for (const q of ["((2*2)+4", "200+(10%)", "۱۰۰۰×(۲٫۵)", "(10 mod 3)+5", "\u200f۲+(۲)\u200e", "0.1+0.2-0.3"]) {
      const b = bot();
      const message = sent(await b.query(q));
      await b.choose(q);
      assert.deepEqual(sent(await b.query("")), message, q);
    }
  });
  test("resending from the history does not save again", async () => {
    const b = bot();
    await b.choose("1+1");
    const [entry] = (await b.query("")).results;
    assert.match(entry.id, /^history:\d+$/);
    await b.choose("", entry.id);
    await b.choose("9+9", entry.id);
    assert.equal((await b.query("")).results.length, 1);
  });
  test("typing alone saves nothing", async () => {
    const b = bot();
    await b.query("1+1");
    assert.deepEqual((await b.query("")).results, []);
  });
  test("belongs to one person, and /clear deletes only theirs", async () => {
    const b = bot();
    const other = { id: 43, language_code: "en" };
    await b.choose("1+1");
    await b.choose("2+2", "equation", other);
    assert.match((await b.say("/clear")).text, /deleted/);
    assert.deepEqual((await b.query("")).results, []);
    assert.deepEqual(sent(await b.query("", other)), ["2+2 = <b>4</b>"]);
  });
  test("result ids are unique and within Telegram's 64 bytes", () => {
    const entries = Array.from({ length: 10 }, (_, i) => ({ id: 2 ** 50 + i, expr: "1", result: "1" }));
    const ids = showHistory(entries).results.map((r: any) => r.id as string);
    assert.equal(new Set(ids).size, 10);
    assert.ok(ids.every((id) => id.length <= 64));
  });
});

describe("private messages", () => {
  for (const text of ["/start", "/start help", "/help", "/help@TestBot", "hello", undefined]) {
    test(`${text} gets the help text`, async () => {
      const answer = await bot().say(text);
      assert.deepEqual([answer.method, answer.chat_id, answer.parse_mode], ["sendMessage", 5, "HTML"]);
      assert.match(answer.text, /@Test&lt;Bot&gt; 2\*\(3\+4\)/);
      assert.equal(answer.reply_markup.inline_keyboard[0][0].switch_inline_query_current_chat, "2*(3+4)");
    });
  }
  test("the HTML of the help text is balanced", async () => {
    const { text } = await bot().say("/help");
    for (const tag of ["b", "code"]) {
      assert.equal(text.split(`<${tag}>`).length, text.split(`</${tag}>`).length, tag);
    }
    assert.doesNotMatch(text.replace(/<\/?(?:b|code)>/g, ""), /[<>]/);
  });
  test("stays silent in groups, channels and on its own inline messages", async () => {
    const b = bot();
    for (const type of ["group", "supergroup", "channel"]) assert.equal(await b.say("/help", { chat: { id: 5, type } }), null);
    assert.equal(await b.say("2+2 = 4", { via_bot: { id: 1 } }), null);
    assert.equal(await b.say("hi", { from: undefined }), null);
    assert.deepEqual(b.points, []);
  });
});

test("HTML is escaped once", () => {
  assert.equal(escapeHtml("<a href=\"x\">&amp;</a>"), "&lt;a href=\"x\"&gt;&amp;amp;&lt;/a&gt;");
  assert.deepEqual(sent(showHistory([{ id: 1, expr: "<b>&", result: "<i>" }])), ["&lt;b&gt;&amp; = <b>&lt;i&gt;</b>"]);
});
