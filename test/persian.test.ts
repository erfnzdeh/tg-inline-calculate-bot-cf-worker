// Persian input and output.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { evaluate, formatNumber, simplify, solve } from "../src/calc.ts";
import { randomizer, toPersianDigits } from "./helpers.ts";

const equation = (query: string) => Object.values(solve(query)).join(" = ");

describe("Persian digits in the query give a Persian result", () => {
  const cases: [string, string][] = [
    ["۲+۲", "۲+۲ = ۴"], ["((۲×۳)+(۴÷۲))", "۲×۳+۴÷۲ = ۸"], ["۱۰−۲۵", "۱۰−۲۵ = -۱۵"], ["۱٫۵+۱", "۱٫۵+۱ = ۲٫۵"], ["1.۵+۱", "1.۵+۱ = ۲٫۵"],
    ["۱٬۰۰۰٬۰۰۰+۱", "۱٬۰۰۰٬۰۰۰+۱ = ۱٬۰۰۰٬۰۰۱"], ["۱،۰۰۰+۱", "۱،۰۰۰+۱ = ۱٬۰۰۱"], ["۱۲۳۴۵۶۷۸۹۰+۰", "۱۲۳۴۵۶۷۸۹۰+۰ = ۱٬۲۳۴٬۵۶۷٬۸۹۰"],
    ["max(۱،(۲))", "max(۱،۲) = ۲"], ["۲۰۰+۱۰٪", "۲۰۰+۱۰٪ = ۲۲۰"], ["(۱۵٪) of (۸۰)", "۱۵٪ of ۸۰ = ۱۲"], ["۲×(−۳)", "۲×(−۳) = -۶"],
    ["sin(۳۰°)", "sin(۳۰°) = ۰٫۵"], ["√(۱۶)", "√۱۶ = ۴"], ["۵!", "۵! = ۱۲۰"], ["(۵)²", "۵² = ۲۵"], ["۱/۳", "۱/۳ = ۰٫۳۳۳۳۳۳۳۳۳۳۳۳۳۳۳"],
    ["۱/۱۰^۱۰", "۱/۱۰^۱۰ = ۱ × ۱۰^-۱۰"], ["۱۷۱!", "۱۷۱! = ∞"], ["۲+۲ =", "۲+۲ = ۴"], ["2*۳", "2*۳ = ۶"], ["(۲+۳", "۲+۳ = ۵"],
  ];
  for (const [input, expected] of cases) test(input, () => assert.equal(equation(input), expected));
});

describe("other digits give a Latin result", () => {
  for (const [input, expected] of [["2+2", "2+2 = 4"], ["1000*2.5", "1000*2.5 = 2,500"], ["٢+٢", "٢+٢ = 4"], ["pi*0", "pi*0 = 0"], ["2×3٫5", "2×3٫5 = 7"]] as const) {
    test(input, () => assert.equal(equation(input), expected));
  }
});

describe("invisible characters are ignored and not sent", () => {
  const marks = { ZWNJ: "\u200c", ZWJ: "\u200d", ZWSP: "\u200b", LRM: "\u200e", RLM: "\u200f", ALM: "\u061c", RLE: "\u202b", PDF: "\u202c", RLI: "\u2067", PDI: "\u2069", BOM: "\ufeff", SHY: "\u00ad" };
  for (const [name, mark] of Object.entries(marks)) {
    test(name, () => {
      assert.equal(equation([..."((۱۲×۲)+۴)="].join(mark) + mark), "۱۲×۲+۴ = ۲۸");
      assert.equal(equation(`${mark}2+(2)${mark}`), "2+2 = 4");
    });
  }
});

test("Persian and Latin versions of 5,000 random calculations agree", () => {
  const { int, pick } = randomizer(1404);
  const number = () => pick([String(int(100_000)), (int(10_000) / 100).toString()]);
  const build = (depth: number): string =>
    depth === 0 ? number() : `(${build(depth - 1)}${pick(["+", "-", "*", "/", "^2*", "%*"])}${build(depth - 1)})`;
  let compared = 0;
  for (let i = 0; i < 5_000; i++) {
    const latin = build(1 + int(3));
    const persian = toPersianDigits(latin).replaceAll(".", "٫").replaceAll("*", "×").replaceAll("-", "−");
    let value: number;
    try {
      value = evaluate(latin);
    } catch {
      continue;
    }
    const { expr, result } = solve(persian);
    assert.equal(evaluate(persian), value, latin);
    assert.equal(result, toPersianDigits(formatNumber(value).replaceAll(",", "٬").replaceAll(".", "٫")), latin);
    assert.equal(expr, toPersianDigits(simplify(latin)).replaceAll(".", "٫").replaceAll("*", "×").replaceAll("-", "−"), latin);
    // A result can be pasted into the next calculation.
    if (!result.includes("∞")) assert.equal(formatNumber(evaluate(result.replace(" × ", "×"))), formatNumber(value), result);
    compared++;
  }
  assert.ok(compared > 4_000, `only ${compared}`);
});
