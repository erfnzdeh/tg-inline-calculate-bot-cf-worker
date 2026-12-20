import assert from "node:assert/strict";
import { test } from "node:test";
import { CalcError, evaluate, formatNumber, isBareNumber, simplify, solve } from "../src/calc.ts";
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

const simplified: [string, string][] = [
  // Dropped
  ["((2*2)+4)", "2*2+4"],
  ["((2*2)+4", "2*2+4"],
  ["( 2 * 2 ) + 4", "2 * 2 + 4"],
  ["(((7)))+1", "7+1"],
  ["2+(3+4)", "2+3+4"],
  ["2+(3-4)", "2+3-4"],
  ["2*(3*4)", "2*3*4"],
  ["2*(3/4)", "2*3/4"],
  ["(8/4)/2", "8/4/2"],
  ["5-(2*3)", "5-2*3"],
  ["-(2*3)", "-2*3"],
  ["-(2^2)", "-2^2"],
  ["(-2)+3", "-2+3"],
  ["2^(3^2)", "2^3^2"],
  ["2^(10)", "2^10"],
  ["(5)²", "5²"],
  ["(5)!", "5!"],
  ["√(9)", "√9"],
  ["√((9))", "√9"],
  ["2(pi)", "2pi"],
  ["10 mod(3)", "10 mod 3"],
  ["(pi)mod 2", "pi mod 2"],
  ["sqrt((1+3))", "sqrt(1+3)"],
  ["max((1000),(2*3))", "max(1000,2*3)"],
  ["(200+10%)+5", "200+10%+5"],
  ["(50%)*8", "50%*8"],
  ["((۲×۲)+۴)", "۲×۲+۴"],
  // Closed
  ["2*(3+4", "2*(3+4)"],
  ["sqrt(16", "sqrt(16)"],
  // Needed
  ["2*(3+4)", "2*(3+4)"],
  ["2-(3+4)", "2-(3+4)"],
  ["2-(3-4)", "2-(3-4)"],
  ["8/(4/2)", "8/(4/2)"],
  ["8/(4*2)", "8/(4*2)"],
  ["2*(7 mod 4)", "2*(7 mod 4)"],
  ["-(10 mod 3)", "-(10 mod 3)"],
  ["(2^3)^2", "(2^3)^2"],
  ["(-2)^2", "(-2)^2"],
  ["(2+3)!", "(2+3)!"],
  ["(1+2)(3+4)", "(1+2)(3+4)"],
  ["2(3)", "2(3)"],
  ["2(e)+3", "2(e)+3"],
  ["(0)x10", "(0)x10"],
  ["200+(10%)", "200+(10%)"],
  ["2+(3+10%)", "2+(3+10%)"],
  ["(0+2)*1", "(0+2)*1"],
  ["sqrt(16)", "sqrt(16)"],
  ["sqrt (16)", "sqrt (16)"],
  ["max((1,000)+1, 5)", "max((1,000)+1, 5)"],
  // Same calculation, but the float result would differ
  ["1+(10^16-10^16)", "1+(10^16-10^16)"],
  // Easier to read with
  ["2*(-3)", "2*(-3)"],
  ["5-(-3)", "5-(-3)"],
  ["2*((-3))", "2*(-3)"],
  ["2^(-1)", "2^(-1)"],
  ["(3!)!", "(3!)!"],
  ["√(2^3)", "√(2^3)"],
  ["(6/2)(1+2)", "(6/2)(1+2)"],
  ["(sin 2)*3", "(sin 2)*3"],
  ["3*(sin 2)", "3*sin 2"],
  ["(sin(2))*3", "sin(2)*3"],
  ["(3)x(4)", "3x4"],
  ["3x(pi)", "3x pi"],
  ["(6/2)*(1+2)", "6/2*(1+2)"],
];

for (const [input, expected] of simplified) {
  test(`simplify ${input} → ${expected}`, () => {
    assert.equal(simplify(input), expected);
    assert.equal(simplify(expected), expected);
    assert.equal(formatNumber(evaluate(expected)), formatNumber(evaluate(input)));
  });
}

test("simplifying never changes a result", () => {
  // A fixed seed keeps failures reproducible.
  let seed = 1;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const pick = <T>(list: T[]) => list[random(list.length)]!;
  const build = (depth: number): string => {
    if (depth === 0) return pick(["2", "3", "7", "1.5", "pi", "10%", "e", "-4", "3!"]);
    const inner = () => (random(3) ? `(${build(depth - 1)})` : build(depth - 1));
    return pick([
      () => inner() + pick(["+", "-", "*", "/", "^", " mod ", "%", ""]) + inner(),
      () => inner() + pick(["+", "-", "*", "/"]) + inner(),
      () => pick(["-", "√", "abs", "sqrt "]) + inner(),
      () => inner() + pick(["!", "%", "°", "²"]),
    ])();
  };
  let checked = 0;
  for (let i = 0; i < 20_000; i++) {
    const input = build(1 + random(4));
    let before: string;
    try {
      before = formatNumber(evaluate(input));
    } catch {
      continue;
    }
    const short = simplify(input);
    assert.equal(formatNumber(evaluate(short)), before, `${input} → ${short}`);
    assert.ok(short.length <= input.length + 2, `${input} → ${short}`);
    checked++;
  }
  assert.ok(checked > 5000);
});

test("Persian digits in, Persian digits out", () => {
  const equation = (query: string) => Object.values(solve(query)).join(" = ");
  assert.equal(equation("((۲×۲)+۴) ="), "۲×۲+۴ = ۸");
  assert.equal(equation("۱۰۰۰×۲٫۵"), "۱۰۰۰×۲٫۵ = ۲٬۵۰۰");
  assert.equal(equation("۵/۲-۱۰"), "۵/۲-۱۰ = -۷٫۵");
  assert.equal(equation("۱۰^۲۱"), "۱۰^۲۱ = ۱ × ۱۰^۲۱");
  assert.equal(equation("1000*2"), "1000*2 = 2,000");
  // A result can be typed back in.
  assert.equal(evaluate(solve("۱۰۰۰×۲٫۵").result), 2500);
});

test("bare numbers are not calculations", () => {
  assert.equal(isBareNumber("42"), true);
  assert.equal(isBareNumber(" ۱۲ "), true);
  assert.equal(isBareNumber("pi"), false);
  assert.equal(isBareNumber("-4"), false);
  assert.deepEqual(calculate("42").results, []);
  assert.deepEqual(calculate("(42)").results, []);
});

test("inline answer offers only the full equation", () => {
  const results = calculate("1000*1000 =").results as any[];
  assert.equal(results.length, 1);
  const [equation] = results;
  assert.equal(equation.title, "= 1,000,000");
  assert.equal(equation.input_message_content.message_text, "1000*1000 = <b>1,000,000</b>");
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
