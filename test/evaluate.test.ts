// What the calculator computes: precedence, functions, number formats, errors.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalcError, evaluate, formatNumber, isBareNumber, normalize } from "../src/calc.ts";
import { APPLY, join, OPS, printFull, randomizer, type Tree } from "./helpers.ts";

const show = (input: string) => formatNumber(evaluate(input));

function table(name: string, cases: [string, string][]) {
  describe(name, () => {
    for (const [input, expected] of cases) {
      test(`${JSON.stringify(input)} → ${expected}`, () => assert.equal(show(input), expected));
    }
  });
}

function failures(name: string, cases: [string, RegExp][]) {
  describe(name, () => {
    for (const [input, message] of cases) {
      test(`${JSON.stringify(input)} fails with ${message}`, () => {
        assert.throws(() => evaluate(input), (e) => e instanceof CalcError && message.test(e.message));
      });
    }
  });
}

describe("explicit parentheses win, for every pair of operators", () => {
  for (const first of OPS) {
    for (const second of OPS) {
      const left = `(${join("7", first, "3")})`;
      const right = `(${join("3", second, "2")})`;
      test(join(left, second, "2"), () => {
        const expected = APPLY[second](APPLY[first](7, 3), 2);
        assert.equal(show(join(left, second, "2")), formatNumber(expected));
      });
      test(join("7", first, right), () => {
        const expected = APPLY[first](7, APPLY[second](3, 2));
        assert.equal(show(join("7", first, right)), formatNumber(expected));
      });
    }
  }
});

table("signs and powers", [
  ["+-+-3", "3"], ["5--3", "8"], ["5+-3", "2"], ["2*-3", "-6"], ["2/-4", "-0.5"], ["-3!", "-6"],
  ["-2^2", "-4"], ["-2^-2", "-0.25"], ["2^-2^2", "0.0625"], ["2^3^0", "2"],
  ["-√4", "-2"], ["0^0", "1"], ["-0", "0"], ["0*-1", "0"], ["2²³", "256"], ["(2²)³", "64"], ["-5²", "-25"],
]);

table("factorials", [
  ["0!", "1"], ["1!", "1"], ["5!^2", "14,400"], ["2^3!", "64"], ["4!/2!", "12"], ["(5!)/(3!*2!)", "10"],
  ["20!", "2,432,902,008,176,640,000"], ["170!", "7.25741561530799 × 10^306"], ["-171!", "-∞"],
]);

table("percentages", [
  ["100+10%+10%", "121"], ["100+10%-10%", "99"], ["100-10%*2", "99.8"], ["100*10%", "10"], ["10%*100", "10"],
  ["100/10%", "1,000"], ["100+(10%)", "100.1"], ["(100+50)+10%", "165"], ["100+50+10%", "165"],
  ["100+(50+10%)", "155"], ["100+-10%", "90"], ["10%+10%", "0.11"], ["200+(5*2)%", "220"], ["(50%)^2", "0.25"],
  ["50% of 50% of 80", "20"], ["5%-3", "-2.95"], ["5%(3)", "2"], ["5% of (3)", "0.15"], ["100-100%", "0"],
  ["0+10%", "0"], ["-200+10%", "-220"], ["2*100+10%", "220"], ["100+10%^2", "100.01"],
]);

table("remainders", [
  ["10%3", "1"], ["10 mod 4 mod 2", "0"], ["-5 mod 3", "-2"], ["5 mod -3", "2"], ["5.5 mod 2", "1.5"],
  ["2*7 mod 4", "2"], ["2*(7 mod 4)", "6"], ["2^10 mod 1000", "24"], ["10%pi*0", "0"], ["17%(5)", "2"], ["17%√9", "2"],
]);

table("implicit multiplication", [
  ["2pi*0", "0"], ["2(3)(4)", "24"], ["(2)(3)", "6"], ["2√9", "6"], ["√16√16", "16"], ["2sin(pi/2)", "2"],
  ["3!(2)", "12"], ["abs(-3)(2)", "6"], ["1/2(4)", "2"], ["6/2(1+2)", "9"], ["2(3)^2", "18"], ["2(-3)", "-6"],
  ["(-2)(-3)", "6"], ["2e/e", "2"], ["3x(2)", "6"], ["0x10", "16"], ["0 x 10", "0"],
]);

table("functions", [
  ["sin 90°", "1"], ["cos(180°)", "-1"], ["tan(45°)", "1"], ["sin(360°)", "0"], ["cos 60 deg", "0.5"],
  ["sin(asin(0.5))", "0.5"], ["acos 1", "0"], ["atan(1)*4/pi", "1"], ["sinh(0)", "0"], ["cosh(0)", "1"], ["tanh(0)", "0"],
  ["√√16", "2"], ["√2^2", "2"], ["sqrt(sqrt(16))", "2"], ["cbrt(-8)", "-2"], ["exp(0)", "1"], ["exp(ln(5))", "5"],
  ["ln(0)", "-∞"], ["log 1000", "3"], ["log2 8", "3"], ["log10 100", "2"], ["log(81, 3)", "4"], ["log(0.001)", "-3"],
  ["floor(-2.5)", "-3"], ["ceil(-2.5)", "-2"], ["max(5)", "5"], ["min(-1,-2,-3)", "-3"], ["max(min(1,2),min(3,4))", "3"],
  ["max(1,000)", "1"], ["max((1,000), 5)", "1,000"], ["max((1,000)+1, 5)", "1,001"], ["sqrt(3^2+4^2)", "5"],
  ["SIN(PI/2)", "1"], ["Max(2, Min(9, 4))", "4"], ["abs(-3)!", "6"], ["sqrt 16 + 9", "13"],
]);

table("round", [
  ["round(2.4)", "2"], ["round(2.5)", "3"], ["round(-2.4)", "-2"], ["round(-2.5)", "-3"], ["round(1.005, 2)", "1.01"],
  ["round(-1.005, 2)", "-1.01"], ["round(8.345, 2)", "8.35"], ["round(1234, -2)", "1,200"], ["round(1250, -2)", "1,300"],
  ["round(4, -3)", "0"], ["round(pi, 4)", "3.1416"], ["round(1e300, 10)", "1 × 10^300"], ["round(1.5, 1000)", "1.5"],
  ["round(1e-7, 7)", "0.0000001"], ["round(1e-7, 3)", "0"], ["round(171!)", "∞"], ["round(0.5)+round(-0.5)", "0"],
]);

table("no floating point noise", [
  ["0.1+0.2-0.3", "0"], ["0.3-0.1-0.2", "0"], ["1-0.9-0.1", "0"], ["4.35-4-0.35", "0"], ["0.1+1.1-1.2", "0"], ["2/3+(1/3-1)", "0"],
  ["√2^2-2", "0"], ["(√2)^2-2", "0"], ["1/3*3", "1"], ["0.1*3", "0.3"], ["4.35*100", "435"], ["1.1*1.1", "1.21"],
  ["0.1+0.7", "0.8"], ["1.15+2.30", "3.45"], ["sin(pi)", "0"], ["tan(pi)", "0"], ["1e3*(0.1+0.2-0.3)", "0"],
  // Small differences that are real must survive.
  ["9007199254740991-9007199254740990", "1"], ["1.00000000000001-1", "9.99200722162641 × 10^-15"],
  ["1e-20+1e-20", "2 × 10^-20"], ["1e-20-3e-20", "-2 × 10^-20"], ["0.000001-0.0000001", "0.0000009"],
]);

table("ways to write a number", [
  ["5.+1", "6"], [".5+.5", "1"], ["1e3*2", "2,000"], ["2e+3*1", "2,000"], ["2.5e-3*2", "0.005"], ["1E3+1", "1,001"],
  ["0xFF+1", "256"], ["0b101*2", "10"], ["1_000_000+1", "1,000,001"], ["1,234,567.5+0", "1,234,567.5"], ["007+1", "8"],
  ["2 \t * \n 3", "6"], ["2\u00a0+\u00a02", "4"], ["\u200e1\u200c2+\u200f2", "14"], ["3×4÷2−1", "5"], ["3·4", "12"], ["3⋅4–2", "10"], ["τ/π", "2"], ["2+2 ==", "4"],
]);

failures("incomplete", [
  ["", /^Incomplete/], ["   ", /^Incomplete/], ["=", /^Incomplete/], ["2+", /^Incomplete/], ["2*(", /^Incomplete/],
  ["(", /^Incomplete/], ["()", /^Incomplete/], ["2()", /^Incomplete/], ["sqrt()", /^Incomplete/], ["sin", /^Incomplete/],
  ["2^", /^Incomplete/], ["√", /^Incomplete/], ["max(1,", /^Incomplete/], ["3* *2", /^Incomplete/], ["3//2", /^Incomplete/],
]);

failures("malformed", [
  ["2 3", /^Unexpected input/], ["2)", /^Unexpected input/], ["(2))", /^Unexpected input/], ["1.5.2", /^Unexpected input/],
  ["1,00+1", /^Unexpected input/], ["1,0000+1", /^Unexpected input/], ["2(3)4", /^Unexpected input/], ["pi 2", /^Unexpected input/],
  [".", /^(Invalid number|Unexpected)/], ["2+2=4", /^Unexpected "="/], ["$5", /^Unexpected "\$"/], ["2;3", /^Unexpected ";"/],
  ["[2]", /^Unexpected "\["/], ["(1,2)", /^Expected "\)"/], ["foo(2)", /^Unknown name "foo"/], ["2*hello", /^Unknown name "hello"/],
  ["__proto__", /^Unexpected "_"/], ["constructor", /^Unknown name/], ["hasownproperty(1)", /^Unknown name/],
]);

failures("impossible mathematics", [
  ["1/0", /^Division by zero/], ["1/(2-2)", /^Division by zero/], ["0/0", /^Division by zero/], ["1/(0.1+0.2-0.3)", /^Division by zero/],
  ["5 mod 0", /^Division by zero/], ["5%(0)", /^Division by zero/], ["sqrt(-1)", /^Not a real/], ["√-4", /^Not a real/],
  ["(-8)^0.5", /^Not a real/], ["ln(-1)", /^Not a real/], ["asin(2)", /^Not a real/], ["log(1,1)", /^Not a real/],
  ["171!-171!", /^Not a real/], ["(-3)!", /^Factorial/], ["2.5!", /^Factorial/], ["fact(-1)", /^Factorial/],
  ["tan(90°)", /^tan is undefined/], ["tan(270°)", /^tan is undefined/], ["cot(180°)", /^cot is undefined/],
  ["sin(1,2)", /^Wrong number/], ["log(1,2,3)", /^Wrong number/], ["round(1,2,3)", /^Wrong number/], ["round(1.5, 0.5)", /^round needs/],
]);

describe("limits", () => {
  const nested = (n: number) => "(".repeat(n) + "1" + ")".repeat(n);
  test("accepts 256 characters and refuses 257", () => {
    assert.equal(evaluate("1+".repeat(127) + "10"), 137);
    assert.throws(() => evaluate("1+".repeat(128) + "1"), /too long/);
  });
  test("accepts deep nesting and refuses absurd nesting", () => {
    assert.equal(evaluate(nested(90)), 1);
    assert.throws(() => evaluate(nested(110)), /nested too deeply/);
  });
  test("many groups side by side are not deep", () => assert.equal(evaluate("(1)+".repeat(60) + "1"), 61));
});

describe("mathematical identities hold for many values", () => {
  const identities: [string, string][] = [
    ["sin(X)^2+cos(X)^2", "1"], ["tan(X)*cot(X)", "1"], ["sin(2*X)", "2*sin(X)*cos(X)"], ["exp(X)*exp(Y)", "exp(X+Y)"],
    ["ln(X*Y)", "ln(X)+ln(Y)"], ["log(X,Y)", "ln(X)/ln(Y)"], ["√(X^2)", "abs(X)"], ["cbrt(X)^3", "X"], ["cosh(X)^2-sinh(X)^2", "1"],
    ["(X+Y)^2", "X^2+2*X*Y+Y^2"], ["(X-Y)(X+Y)", "X^2-Y^2"], ["X/(Y/X)", "X^2/Y"], ["floor(X)+X mod 1", "X"],
    ["max(X,Y)+min(X,Y)", "X+Y"], ["X+Y%", "X*(1+Y/100)"], ["X-Y%", "X*(1-Y/100)"], ["X^Y", "exp(Y*ln(X))"], ["X°", "X*pi/180"],
  ];
  for (const [left, right] of identities) {
    test(`${left} = ${right}`, () => {
      const { int } = randomizer(7);
      for (let i = 0; i < 50; i++) {
        const [x, y] = [0.25 + int(300) / 97, 1.25 + int(300) / 89].map((n) => n.toFixed(4)) as [string, string];
        const value = (s: string) => evaluate(s.replaceAll("X", x).replaceAll("Y", y));
        const [a, b] = [value(left), value(right)];
        assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)), `X=${x} Y=${y}: ${a} vs ${b}`);
      }
    });
  }
});

test("agrees with an independent evaluator on 20,000 random expressions", () => {
  const { int, pick } = randomizer(2024);
  const build = (depth: number): Tree =>
    depth === 0 || !int(5) ? 1 + int(9) : { op: pick(["+", "-", "*", "mod"] as const), left: build(depth - 1), right: build(depth - 1) };
  // Whole numbers only, so every step is exact and the results must be identical.
  const value = (t: Tree): number => (typeof t === "number" ? t : APPLY[t.op](value(t.left), value(t.right)));
  let compared = 0;
  for (let i = 0; i < 20_000; i++) {
    const tree = build(4);
    const text = printFull(tree);
    const expected = value(tree);
    if (Number.isNaN(expected)) assert.throws(() => evaluate(text), /Division by zero/, text);
    else {
      assert.equal(evaluate(text) + 0, expected + 0, text);
      compared++;
    }
  }
  assert.ok(compared > 10_000, `only ${compared}`);
});

test("random garbage gives a number or a CalcError, never a crash", () => {
  const { int, pick } = randomizer(99);
  const pieces = ["1", "2.5", "۳", "٤", "(", ")", "+", "-", "*", "/", "^", "!", "%", "°", "√", ",", ".", "٫", "٬", "،", " ", "pi", "e", "x", "mod",
    "of", "sin", "max(", "log2", "deg", "=", "²", "0x", "1e", "_", "<", "&", "\"", "🙂", "\u200c", "\n"];
  for (let i = 0; i < 30_000; i++) {
    const input = Array.from({ length: 1 + int(12) }, () => pick(pieces)).join("");
    try {
      assert.equal(typeof formatNumber(evaluate(input)), "string");
    } catch (error) {
      assert.ok(error instanceof CalcError, `${JSON.stringify(input)}: ${error}`);
    }
  }
});

describe("formatNumber", () => {
  const cases: [number, string][] = [
    [0, "0"], [-0, "0"], [Infinity, "∞"], [-Infinity, "-∞"], [999, "999"], [1000, "1,000"], [-1000, "-1,000"], [100000, "100,000"],
    [1234567.891, "1,234,567.891"], [0.1234567, "0.1234567"], [1000.0001, "1,000.0001"], [0.30000000000000004, "0.3"],
    [Number.MAX_SAFE_INTEGER, "9,007,199,254,740,991"], [1e20, "100,000,000,000,000,000,000"], [1e21, "1 × 10^21"], [-1.5e21, "-1.5 × 10^21"],
    [1e-9, "0.000000001"], [1.5e-7, "0.00000015"], [9.9e-10, "9.9 × 10^-10"], [-2e-30, "-2 × 10^-30"], [Number.MAX_VALUE, "1.79769313486232 × 10^308"],
  ];
  for (const [n, expected] of cases) test(`${n} → ${expected}`, () => assert.equal(formatNumber(n), expected));

  test("what it writes can be typed back in", () => {
    const { int } = randomizer(5);
    for (let i = 0; i < 5_000; i++) {
      const n = (int(2_000_000_000) - 1e9) / 10 ** int(8) * 10 ** int(16);
      const back = evaluate(formatNumber(n).replace(" × ", "*"));
      assert.ok(Math.abs(back - n) <= Math.abs(n) * 1e-14, `${n} → ${formatNumber(n)} → ${back}`);
    }
  });
});

describe("normalize and isBareNumber", () => {
  test("normalize is stable", () => {
    for (const s of ["۱۲٫۵×(٣−١)²", "  2+2 == ", "SIN(Π)", "۱٬۰۰۰، ۲"]) assert.equal(normalize(normalize(s)), normalize(s));
  });
  for (const s of ["1,234.5", "\u200f۱٬۰۰۰\u200c", "۱٬۰۰۰", "1e5", "0xff", ".5", "42 ="]) test(`${s} is bare`, () => assert.equal(isBareNumber(s), true));
  for (const s of ["", "1+1", "(1)", "50%", "5!", "e", "1 2", "$"]) test(`${JSON.stringify(s)} is not bare`, () => assert.equal(isBareNumber(s), false));
});
