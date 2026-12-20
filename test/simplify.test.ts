// Which parentheses are sent: only needed or helpful ones, without changing the meaning.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { evaluate, formatNumber, simplify } from "../src/calc.ts";
import { APPLY, join, needsParens, OPS, printFull, printMinimal, randomizer, toPersianDigits, type Tree } from "./helpers.ts";

const result = (s: string) => formatNumber(evaluate(s));

function table(name: string, cases: [string, string][]) {
  describe(name, () => {
    for (const [input, expected] of cases) {
      test(`${input} → ${expected}`, () => {
        assert.equal(simplify(input), expected);
        assert.equal(simplify(expected), expected, "a second pass changes nothing");
        assert.equal(result(expected), result(input));
      });
    }
  });
}
const unchanged = (name: string, inputs: string[]) => table(name, inputs.map((s) => [s, s]));

describe("every pair of operators, grouped both ways", () => {
  for (const first of OPS) {
    for (const second of OPS) {
      const a = join("7", first, "3");
      const left = join(`(${a})`, second, "2");
      test(left, () => assert.equal(simplify(left), needsParens(second, first, "left") ? left : join(a, second, "2")));
      const b = join("3", second, "2");
      const right = join("7", first, `(${b})`);
      test(right, () => assert.equal(simplify(right), needsParens(first, second, "right") ? right : join("7", first, b)));
    }
  }
});

table("deeply nested", [
  ["((((1+2))*((3+4))))", "(1+2)*(3+4)"],
  ["(((1+2)+3)+4)", "1+2+3+4"],
  ["(1+(2+(3+(4+5))))", "1+2+3+4+5"],
  ["(1-(2-(3-(4-5))))", "1-(2-(3-(4-5)))"],
  ["(((1-2)-3)-4)", "1-2-3-4"],
  ["(2*(3*(4/(5*6))))", "2*3*4/(5*6)"],
  ["((((2)^(3))^(2)))", "(2^3)^2"],
  ["((a))".replaceAll("a", "pi/2"), "pi/2"],
  ["(((2*3)+(4*5))/((6-1)-(2+1)))", "(2*3+4*5)/(6-1-(2+1))"],
  ["sqrt(((3)^(2))+((4)^(2)))", "sqrt(3^2+4^2)"],
  ["((-(3))+(√((3^2)-(4*(1)*(2)))))/(2*(1))", "(-3+√(3^2-4*1*2))/(2*1)"],
  ["max(((1)+(2)),(min(((3)),(4))))", "max(1+2,min(3,4))"],
  ["abs(((2)-(5)))*((2))", "abs(2-5)*2"],
]);

table("left open", [
  ["(2", "2"], ["((((2+3", "2+3"], ["2*(3+(4*5", "2*(3+4*5)"], ["sqrt(abs(-16", "sqrt(abs(-16))"], ["max(1,(2+3", "max(1,2+3)"], ["2*(3+4 ", "2*(3+4)"],
]);

table("spacing", [
  ["2 * ( 3 )", "2 * 3"], ["(  (2) + 3  ) * 4", "(  2 + 3  ) * 4"], ["( 1 + 2 ) + 3", "1 + 2 + 3"], ["2*( 3+4 )", "2*( 3+4 )"],
  ["10 mod(3)", "10 mod 3"], ["(10)mod(3)", "10 mod 3"], ["(15%)of(80)", "15% of 80"], ["(pi)mod(2)", "pi mod 2"],
  ["(3)x(4)", "3x4"], ["3x(pi)", "3x pi"], ["(90)°", "90°"], ["sin (  (1) )", "sin (  1 )"],
]);

table("signs", [
  ["(-2)+3", "-2+3"], ["((-2))", "-2"], ["(-(3))", "-3"], ["-((2+3))", "-(2+3)"], ["(-2)*3", "-2*3"], ["(-2)(3)", "-2(3)"], ["2+(-3)", "2+(-3)"],
  ["2+((-3)+4)", "2+(-3+4)"], ["(-2)*(-3)", "-2*(-3)"], ["max((-1),(-2))", "max(-1,-2)"], ["sin((-1))", "sin(-1)"], ["5-(−(3))", "5-(−3)"], ["-(2*(3+4))", "-2*(3+4)"],
]);

table("percentages", [
  ["(200+10%)+5", "200+10%+5"], ["5+(200+10%)", "5+(200+10%)"], ["5+((200+10%)+3)", "5+(200+10%+3)"], ["(200+50)+10%", "200+50+10%"],
  ["(200)+10%", "200+10%"], ["200+(10)%", "200+10%"], ["200+(5*2)%", "200+(5*2)%"], ["200+((10)%)", "200+(10%)"], ["(10%)", "10%"],
  ["(50%)*(80)", "50%*80"], ["200*(1+10%)", "200*(1+10%)"], ["-(200+10%)", "-(200+10%)"],
]);

unchanged("tokens that would merge or change meaning", [
  "2(3)", "2(3)(4)", "2(3)²", "2(e)+3", "(0)x10", "(50%)(2)", "max((1,000), 2)", "max(5, (1,000)+1)", "(2²)³", "pi(2)", "0b1(1)",
]);

unchanged("same result by coincidence, but a different calculation", [
  "0+(200+10%)", "5-(3+0)", "5-(3-0)", "8/(4*1)", "8/(4/1)", "(0+2)*1", "1*(2+0)", "(1^2)^3", "(2+0)^1", "0*(3+4)", "2*(0 mod 3)",
]);

unchanged("helpful to the reader", [
  "(2^3)(2)", "(2^3)pi", "(5²)(3)", "(√9)(2)", "(√9)pi", "(1/2)pi", "(6/2)(1+2)", "2^(10)pi", "1/(2)pi",
  "(7 mod 4)*2", "(7 mod 4)(2)", "5+(10 mod 3)", "(10 mod 3)+5", "(10%3)+5", "-(10 mod 3)", "(sin 2)*3", "(sqrt 16)+1", "2*(-3)", "2^(-1)", "(3!)!", "√(2^3)",
]);

table("not over-protected", [
  ["(7 mod 4)", "7 mod 4"], ["max((7 mod 4), 1)", "max(7 mod 4, 1)"], ["(2*10) mod 3", "2*10 mod 3"], ["(max(7 mod 4, 1))+5", "max(7 mod 4, 1)+5"],
  ["(sqrt(1/2))(3)", "sqrt(1/2)(3)"], ["(max(sin 1, 2))*3", "max(sin 1, 2)*3"], ["3*(sin 2)", "3*sin 2"], ["(6/2)*(1+2)", "6/2*(1+2)"], ["(2^3)*2", "2^3*2"], ["a*((7 mod 4)*3)".replace("a", "2"), "2*(7 mod 4)*3"],
]);

test("matches an independent printer on 20,000 random expressions", () => {
  const { int, pick } = randomizer(11);
  const build = (depth: number): Tree =>
    depth === 0 || !int(5) ? 1 + int(9) : { op: pick(OPS), left: build(depth - 1), right: build(depth - 1) };
  // Rounding can make the shorter form differ in the last digits. Then keeping a pair is right.
  const exact = (t: Tree): { value: number; ok: boolean } => {
    if (typeof t === "number") return { value: t, ok: true };
    const [a, b] = [exact(t.left), exact(t.right)];
    const value = APPLY[t.op](a.value, b.value);
    return { value, ok: a.ok && b.ok && Number.isSafeInteger(value) };
  };
  let compared = 0;
  for (let i = 0; i < 20_000; i++) {
    const tree = build(3);
    const full = printFull(tree);
    try {
      evaluate(full);
    } catch {
      continue;
    }
    const short = simplify(full);
    assert.equal(result(short), result(full), full);
    assert.equal(simplify(short), short, `second pass on ${full}`);
    if (!exact(tree).ok) continue;
    assert.equal(short, printMinimal(tree), full);
    assert.equal(simplify(toPersianDigits(full)), toPersianDigits(short), full);
    compared++;
  }
  assert.ok(compared > 5_000, `only ${compared}`);
});

test("only ever removes parentheses, on random input with every feature", () => {
  const { int, pick } = randomizer(3);
  const build = (depth: number): string => {
    if (depth === 0) return pick(["2", "۳", "1.5", "pi", "10%", "e", "-4", "3!", "30°", "1,000", "5²", "sin 1"]);
    const part = () => (int(3) ? `(${build(depth - 1)})` : build(depth - 1));
    return pick([
      () => part() + pick(["+", "-", "*", "/", "^", " mod ", "%", "", " of ", "x", "×", "÷", "−"]) + part(),
      () => pick(["-", "√", "abs", "sqrt ", "log2"]) + part(),
      () => `max(${part()}, ${part()})`,
      () => part() + pick(["!", "%", "°", "²"]),
    ])();
  };
  const bare = (s: string) => s.replace(/[()\s]/g, "");
  let checked = 0;
  for (let i = 0; i < 30_000; i++) {
    const input = build(1 + int(3));
    let before: string;
    try {
      before = result(input);
    } catch {
      continue;
    }
    const short = simplify(input);
    assert.equal(result(short), before, `${input} → ${short}`);
    assert.equal(bare(short), bare(input), `${input} → ${short}`);
    assert.equal(simplify(short), short, `second pass: ${input} → ${short}`);
    checked++;
  }
  assert.ok(checked > 10_000, `only ${checked}`);
});

test("the slowest inputs stay fast", () => {
  const inputs = ["(2)+".repeat(63) + "2", "(".repeat(98) + "2+3" + ")".repeat(98), "(2 mod 3)+".repeat(25) + "2", "√(".repeat(45) + "4"];
  for (const input of inputs) {
    simplify(input);
    const start = performance.now();
    simplify(input);
    const ms = performance.now() - start;
    // Generous, for slow machines: it normally takes about 3 ms.
    assert.ok(ms < 100, `${ms} ms for ${input.slice(0, 20)}`);
  }
});
