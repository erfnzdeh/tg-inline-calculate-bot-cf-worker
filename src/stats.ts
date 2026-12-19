// Usage numbers, kept in Cloudflare's Analytics Engine: one data point per
// update, and the report at /stats that reads them back.
//
// A data point holds the event, a detail, the user's app language, the type of
// chat and the user id (to count active people). It never holds an expression,
// a result or anything else a person typed.
import type { InlineAnswer } from "./inline.ts";

/** The dataset's name in cloudflare.config.ts. */
const DATASET = "mathzippy_bot";
/** Analytics Engine keeps data for three months. */
const MAX_DAYS = 90;

export type Event =
  | "query" // an inline query: result, number, history, or why it has no result
  | "sent" // a tapped result: new, or one from the history list
  | "message" // a private message: /start, /help, /clear or text
  | "error"; // an update that broke

export type Person = { id: number; language_code?: string };
export type Track = (from: Person | undefined, event: Event, detail: string, chatType?: string) => void;

/** Writes events to the dataset. Counting must never break the bot, so failures are only logged. */
export function tracker(dataset: AnalyticsEngineDataset | undefined): Track {
  return (from, event, detail, chatType = "") => {
    try {
      const lang = from?.language_code?.split("-")[0] ?? "";
      dataset?.writeDataPoint({ indexes: [String(from?.id ?? 0)], blobs: [event, detail, lang, chatType] });
    } catch (error) {
      console.error("tracking failed", event, error);
    }
  };
}

/** What became of a non-empty query. Errors quote what was typed, so that part is cut off. */
export function queryKind(answer: InlineAnswer): string {
  if (answer.results.length) return "result";
  if (!answer.button) return "number";
  return answer.button.text.replace(/^⚠️ /u, "").replace(/\s*".*$/s, "");
}

const COMMANDS = ["/start", "/help", "/clear"];

export const messageKind = (command: string | undefined) =>
  command && COMMANDS.includes(command) ? command : "text";

/** "30" from ?days=30, kept between 1 and 90. Seven when missing or not a number. */
export function daysOf(param: string | null): number {
  const n = Math.floor(Number(param ?? 7));
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), MAX_DAYS) : 7;
}

const FROM = `FROM events.analyticsEngine.${DATASET} WHERE timestamp >= $start`;

export const QUERIES = {
  active: `SELECT COUNT(DISTINCT index1) AS people ${FROM} AND blob1 != 'error'`,
  daily: `SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, COUNT(DISTINCT index1) AS people, countIf(blob1 = 'query') AS queries, countIf(blob1 = 'sent') AS sent ${FROM} AND blob1 != 'error' GROUP BY day ORDER BY day LIMIT 100`,
  events: `SELECT blob1 AS event, blob2 AS detail, COUNT(*) AS n ${FROM} GROUP BY event, detail ORDER BY n DESC LIMIT 200`,
};

type Num = number | string;

const TITLES: [Event, string][] = [
  ["query", "Inline queries"],
  ["sent", "Calculations sent"],
  ["message", "Private messages"],
  ["error", "Errors"],
];

/** Plain text, for reading in a terminal. */
export async function report(db: D1Database, sql: AnalyticsSQLBinding, days: number, now = Date.now()): Promise<string> {
  const params = { start: new Date(now - days * 86_400_000).toISOString() };
  const [saved, active, daily, events] = await Promise.all([
    db
      .prepare("SELECT COUNT(*) AS total, COUNT(DISTINCT user_id) AS people FROM history")
      .first<{ total: number; people: number }>(),
    sql.query<{ people: Num }>({ query: QUERIES.active, params }),
    sql.query<{ day: string; people: Num; queries: Num; sent: Num }>({ query: QUERIES.daily, params }),
    sql.query<{ event: string; detail: string; n: Num }>({ query: QUERIES.events, params }),
  ]);

  const out = [
    "Now",
    `  People with a history: ${saved?.people ?? 0} (${saved?.total ?? 0} saved calculations)`,
    "",
    days === 1 ? "Last 24 hours" : `Last ${days} days`,
    `  Active people: ${Number(active.data[0]?.people ?? 0)}`,
  ];
  for (const [event, title] of TITLES) {
    const rows = events.data.filter((r) => r.event === event);
    if (!rows.length) continue;
    const total = rows.reduce((sum, r) => sum + Number(r.n), 0);
    out.push(`  ${title}: ${total} (${rows.map((r) => `${r.detail} ${Number(r.n)}`).join(", ")})`);
  }
  if (daily.data.length) {
    out.push("", "By day (UTC)");
    for (const d of daily.data) {
      out.push(`  ${String(d.day).slice(0, 10)}  ${Number(d.people)} active, ${Number(d.queries)} queries, ${Number(d.sent)} sent`);
    }
  }
  return `${out.join("\n")}\n`;
}
