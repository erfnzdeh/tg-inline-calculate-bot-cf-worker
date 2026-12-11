import assert from "node:assert/strict";
import { test } from "node:test";
import { CalcError, evaluate, formatNumber, isBareNumber } from "../src/calc.ts";
import { calculate, showHistory } from "../src/inline.ts";

const cases: [string, string][] = [
  ["2+2", "4"],
  ["2 + 3 * 4", "14"],
  ["(2+3)*4", "20"],
  ["10/4", "2.5"],
  ["0.1+0.2", "0.3"],
  ["2^3^2", "512"],
  ["2**10", "1,024"],
  ["-2^2", "-4"],
  ["(-2)^2", "4"],
  ["2^-1", "0.5"],
  ["--3", "3"],
  ["5!", "120"],
  ["fact(4)", "24"],
  ["3!!", "720"],
  ["sqrt(16)", "4"],
  ["sqrt 16", "4"],
  ["√9+1", "4"],
  ["cbrt(27)", "3"],
  ["abs(-5)", "5"],
  ["ln(e)", "1"],
  ["log(1000)", "3"],
  ["log(8, 2)", "3"],
  ["log2(8)", "3"],
  ["sin(pi)", "0"],
  ["cos(pi/2)", "0"],
  ["sin(30°)", "0.5"],
  ["cos(60 deg)", "0.5"],
  ["cot(pi/4)", "1"],
  ["2pi", "6.28318530717959"],
  ["2(3+4)", "14"],
  ["(1+2)(3+4)", "21"],
  ["15% of 80", "12"],
  ["200 + 10%", "220"],
  ["200 - 25%", "150"],
  ["50%", "0.5"],
  ["50% * 8", "4"],
  ["10 % 3", "1"],
  ["10 mod 3", "1"],
  ["3 x 4", "12"],
  ["3×4÷2−1", "5"],
  ["۲×۳+۱", "7"],
  ["١٠+٥", "15"],
  ["۱٫۵+۱", "2.5"],
  ["5²", "25"],
  ["1,000,000+1", "1,000,001"],
  ["max(1,200)", "200"],
  ["min(3, 1, 2)", "1"],
  ["max((1,5), 2)", "ERR"],
  ["round(2.567, 2)", "2.57"],
  ["floor(2.9)+ceil(2.1)", "5"],
  ["0x10 + 0b11", "19"],
  ["1e3*2", "2,000"],
  ["2*(3+4", "14"],
  ["7*6=", "42"],
  ["SQRT(4)", "2"],
  ["10^21", "1 × 10^21"],
  ["1/10^10", "1 × 10^-10"],
  ["1/10^7", "0.0000001"],
  ["171!", "∞"],
  ["-1234567.5*1", "-1,234,567.5"],
];

for (const [input, expected] of cases) {
  test(`${input} → ${expected}`, () => {
    if (expected === "ERR") assert.throws(() => evaluate(input), CalcError);
    else assert.equal(formatNumber(evaluate(input)), expected);
  });
}

test("rejects invalid input with CalcError", () => {
  const bad = [
    "", "2+", "*2", "2 3", "1/0", "5 mod 0", "foo(2)", "hello", "sqrt(-1)", "(-1)!", "2.5!",
    "tan(pi/2)", "cot(0)", "()", "2)", "min()", "sin(1,2)", "constructor", "__proto__", "toString(1)",
    "process.exit()", "1".repeat(300), "(".repeat(200), "-".repeat(200) + "1", "√".repeat(200) + "4",
    "2^".repeat(120) + "2",
  ];
  for (const input of bad) assert.throws(() => evaluate(input), CalcError, JSON.stringify(input.slice(0, 20)));
});

test("bare numbers are not calculations", () => {
  assert.equal(isBareNumber("42"), true);
  assert.equal(isBareNumber(" ۱۲ "), true);
  assert.equal(isBareNumber("pi"), false);
  assert.equal(isBareNumber("-4"), false);
  assert.deepEqual(calculate("42").results, []);
});

test("inline answer offers the equation and the bare answer, HTML escaped", () => {
  const [equation, answer] = calculate("1000*1000 =").results as any[];
  assert.equal(equation.title, "= 1,000,000");
  assert.equal(equation.input_message_content.message_text, "1000*1000 = <b>1,000,000</b>");
  assert.equal(answer.input_message_content.message_text, "<code>1000000</code>");
});

test("errors give a help button and nothing to send", () => {
  const answer = calculate("<b>");
  assert.deepEqual(answer.results, []);
  assert.equal(answer.button?.start_parameter, "help");
});

test("history is personal and uncached", () => {
  const answer = showHistory([{ id: 7, expr: "1<2", result: "3" }]);
  assert.equal(answer.cache_time, 0);
  assert.equal(answer.is_personal, true);
  assert.equal((answer.results[0] as any).input_message_content.message_text, "1&lt;2 = <b>3</b>");
});
