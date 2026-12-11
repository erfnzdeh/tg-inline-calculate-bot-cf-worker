// Points Telegram at the deployed Worker. Usage: npm run webhook -- https://<worker-url>
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const env = parseEnv(readFileSync(`${import.meta.dirname}/../.dev.vars`, "utf8"));
const base = process.argv[2];
if (!base || !env.BOT_TOKEN || !env.WEBHOOK_SECRET) {
  throw new Error("Need a Worker URL, and BOT_TOKEN and WEBHOOK_SECRET in .dev.vars");
}

async function call(method: string, params: object = {}) {
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(params),
  });
  const body = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!body.ok) throw new Error(`${method}: ${body.description}`);
  return body.result;
}

await call("setWebhook", {
  url: new URL("/webhook", base).href,
  secret_token: env.WEBHOOK_SECRET,
  allowed_updates: ["message", "inline_query", "chosen_inline_result"],
});
await call("setMyCommands", {
  commands: [
    { command: "help", description: "How to use the calculator" },
    { command: "clear", description: "Delete my history" },
  ],
});
await call("setMyDescription", {
  description: "I calculate math inside any chat. Type my username followed by an expression, such as 2*(3+4).",
});
await call("setMyShortDescription", { short_description: "Inline calculator: type an expression in any chat." });
console.log(await call("getWebhookInfo"));
