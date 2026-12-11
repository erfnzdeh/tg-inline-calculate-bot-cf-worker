# MATHxxxxxBOT: inline calculator bot for Telegram

[@MATHxxxxxBOT](https://t.me/MATHxxxxxBOT) calculates math inside any chat: type `@MATHxxxxxBOT 2*(3+4)` and tap a result.

## What it does

- Tapping the result sends the whole equation, such as `2*(3+4) = 14`.
- An empty query lists your last 10 sent calculations. `/clear` in the bot chat deletes them.
- Operators `+ - * / ^ ! % mod`, brackets, implicit multiplication (`2pi`), `15% of 80`, `200 + 10%`, degrees (`sin(30°)`), Persian and Arabic digits.
- Functions `sqrt cbrt abs ln log log2 exp sin cos tan cot asin acos atan sinh cosh tanh floor ceil round min max`, constants `pi e tau`.
- A half-typed or invalid expression shows the reason on a button, with nothing to send by accident.
- Numbers are 64-bit floats, shown with 15 significant digits.

The Worker and D1 database are both named `mathzippy-bot`, after an earlier bot username.

## Layout

| Path | Contents |
| --- | --- |
| `src/calc.ts` | Parser, evaluator and number formatting (no `eval`) |
| `src/inline.ts` | Builds inline query answers |
| `src/history.ts` | D1 queries |
| `src/index.ts` | Webhook handler |
| `cloudflare.config.ts` | Worker name, D1 binding, variables and secrets |

## Develop and deploy

```bash
npm install
npm test
npm run deploy
```

Deploying needs `cf auth login`.

## Set up from scratch

1. In BotFather: `/newbot`, then `/setinline`, then `/setinlinefeedback` set to `Enabled` (without it, history stays empty).
2. Create `.dev.vars` with `BOT_TOKEN=...` and `WEBHOOK_SECRET=...` (any long random string). The Worker only needs the secret; the token stays local, for the webhook script.
3. `cf d1 create --name mathzippy-bot`, then put the returned ID in `cloudflare.config.ts`.
4. `cf d1 migrations apply <DATABASE_ID> --dir migrations`
5. `grep '^WEBHOOK_SECRET=' .dev.vars > .env.secrets && cf deploy --secrets-file .env.secrets; rm .env.secrets`
6. `npm run webhook -- https://<your-worker>.workers.dev`
