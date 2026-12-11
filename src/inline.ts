import { CalcError, evaluate, formatNumber, isBareNumber } from "./calc.ts";
import type { Entry } from "./history.ts";

export type InlineAnswer = {
  results: object[];
  cache_time: number;
  is_personal?: boolean;
  button?: { text: string; start_parameter: string };
};

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const article = (id: string, title: string, description: string, html: string) => ({
  type: "article",
  id,
  title,
  description,
  input_message_content: { message_text: html, parse_mode: "HTML" },
});

const equation = (expr: string, result: string) => `${escapeHtml(expr)} = <b>${escapeHtml(result)}</b>`;

/** Answer for a non-empty query. Pure, so identical queries can be cached by Telegram. */
export function calculate(query: string): InlineAnswer {
  const expr = query.trim().replace(/\s*=+$/, "");
  const cache_time = 86400;

  if (isBareNumber(expr)) return { results: [], cache_time };

  try {
    const value = evaluate(expr);
    const pretty = formatNumber(value);
    return {
      cache_time,
      results: [
        article("equation", `= ${pretty}`, `Send "${expr} = ${pretty}"`, equation(expr, pretty)),
        article("answer", pretty, "Send only the answer", `<code>${formatNumber(value, false)}</code>`),
      ],
    };
  } catch (error) {
    if (!(error instanceof CalcError)) throw error;
    // No result to tap, so a half-typed expression can never be sent by accident.
    return {
      results: [],
      cache_time,
      button: { text: `⚠️ ${error.message}`.slice(0, 60), start_parameter: "help" },
    };
  }
}

/** Answer for an empty query: the user's own recent calculations. */
export function showHistory(entries: Entry[]): InlineAnswer {
  return {
    cache_time: 0,
    is_personal: true,
    button: { text: "Type an expression, e.g. 2*(3+4) · Help", start_parameter: "help" },
    results: entries.map((e) =>
      article(`history:${e.id}`, `= ${e.result}`, e.expr, equation(e.expr, e.result)),
    ),
  };
}
