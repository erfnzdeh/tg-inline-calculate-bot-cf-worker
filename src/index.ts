import { evaluate, formatNumber } from "./calc.ts";
import { forget, recent, remember } from "./history.ts";
import { calculate, escapeHtml, showHistory } from "./inline.ts";
import { daysOf, messageKind, type Person, queryKind, report, type Track, tracker } from "./stats.ts";

export interface Env {
  DB: D1Database;
  ANALYTICS?: AnalyticsEngineDataset;
  ANALYTICS_SQL?: AnalyticsSQLBinding;
  WEBHOOK_SECRET: string;
  BOT_USERNAME: string;
}

type Update = {
  inline_query?: { id: string; from: Person; query: string; chat_type?: string };
  chosen_inline_result?: { from: Person; query: string; result_id: string };
  message?: {
    chat: { id: number; type: string };
    from?: Person;
    text?: string;
    via_bot?: { id: number };
  };
};

const help = (username: string) => `Hi! I calculate math right inside any chat.

Type <code>@${username} 2*(3+4)</code> in any chat, then tap a result.
Type only <code>@${username} </code> to see your recent calculations.

<b>Operators:</b> + - * / ^ ! % mod, and brackets
<b>Functions:</b> sqrt cbrt abs ln log log2 exp sin cos tan cot asin acos atan sinh cosh tanh floor ceil round min max
<b>Constants:</b> pi, e, tau
<b>Also:</b> <code>15% of 80</code>, <code>200 + 10%</code>, <code>sin(30°)</code>, <code>۲×۳</code>

Your last 10 sent calculations are stored for the history list. /clear deletes them.`;

// Telegram accepts one API call as the body of the webhook response.
const reply = (method: string, params: object) => Response.json({ method, ...params });
const ok = () => new Response("ok");

async function handle(update: Update, env: Env, username: string, track: Track): Promise<Response> {
  const { inline_query, chosen_inline_result: chosen, message } = update;

  if (inline_query) {
    const typed = inline_query.query.trim() !== "";
    const answer = typed
      ? calculate(inline_query.query)
      : showHistory(await recent(env.DB, inline_query.from.id));
    track(inline_query.from, "query", typed ? queryKind(answer) : "history", inline_query.chat_type);
    return reply("answerInlineQuery", { inline_query_id: inline_query.id, ...answer });
  }

  if (chosen) {
    // Only what the user actually sent is stored, never what they merely typed.
    const fromHistory = chosen.result_id.startsWith("history:");
    track(chosen.from, "sent", fromHistory ? "history" : "new");
    const expr = chosen.query.trim().replace(/\s*=+$/, "");
    if (expr && !fromHistory) {
      await remember(env.DB, chosen.from.id, expr, formatNumber(evaluate(expr)));
    }
    return ok();
  }

  if (message?.chat.type === "private" && message.from && !message.via_bot) {
    const send = (text: string) =>
      reply("sendMessage", {
        chat_id: message.chat.id,
        text,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[{ text: "Try it here", switch_inline_query_current_chat: "2*(3+4)" }]],
        },
      });
    const command = message.text?.split(/[\s@]/)[0];
    track(message.from, "message", messageKind(command), "private");
    if (command === "/clear") {
      await forget(env.DB, message.from.id);
      return send("Your history is deleted.");
    }
    return send(help(escapeHtml(username)));
  }

  return ok();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Usage numbers for the last ?days=7, as plain text. Same secret as the webhook.
    if (request.method === "GET" && url.pathname === "/stats") {
      if (!env.WEBHOOK_SECRET || request.headers.get("x-setup-key") !== env.WEBHOOK_SECRET) {
        return new Response("Forbidden", { status: 403 });
      }
      if (!env.ANALYTICS_SQL) return new Response("No ANALYTICS_SQL binding in cloudflare.config.ts\n", { status: 501 });
      try {
        return new Response(await report(env.DB, env.ANALYTICS_SQL, daysOf(url.searchParams.get("days"))));
      } catch (error) {
        console.error("stats failed", error);
        return new Response("The report failed, see the Worker's logs\n", { status: 502 });
      }
    }
    if (request.method !== "POST" || url.pathname !== "/webhook") {
      return new Response(url.pathname === "/" ? "MATHxxxxxBOT is running." : "Not found", {
        status: url.pathname === "/" ? 200 : 404,
      });
    }
    if (!env.WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response("Forbidden", { status: 403 });
    }
    const track = tracker(env.ANALYTICS);
    let update: Update = {};
    try {
      update = await request.json<Update>();
      return await handle(update, env, env.BOT_USERNAME, track);
    } catch (error) {
      // Answer 200 anyway: a non-2xx makes Telegram redeliver the same update forever.
      console.error(error);
      const { inline_query, chosen_inline_result: chosen, message } = update;
      const from = (inline_query ?? chosen ?? message)?.from;
      track(from, "error", inline_query ? "query" : chosen ? "sent" : message ? "message" : "update");
      return ok();
    }
  },
} satisfies ExportedHandler<Env>;
