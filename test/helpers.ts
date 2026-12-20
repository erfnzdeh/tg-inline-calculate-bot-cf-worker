// Shared by the tests. The evaluator and printers here are written separately
// from src/calc.ts on purpose, so the two can be checked against each other.

/** Repeatable random numbers: the same seed always gives the same sequence. */
export function randomizer(seed: number) {
  const int = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  return { int, pick: <T>(list: readonly T[]): T => list[int(list.length)]! };
}

export type Op = "+" | "-" | "*" | "/" | "mod" | "^";
export type Tree = number | { op: Op; left: Tree; right: Tree };

export const OPS: readonly Op[] = ["+", "-", "*", "/", "mod", "^"];

export const APPLY: Record<Op, (a: number, b: number) => number> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
  mod: (a, b) => a % b,
  "^": (a, b) => a ** b,
};

const LEVEL: Record<Op, number> = { "+": 1, "-": 1, "*": 2, "/": 2, mod: 2, "^": 3 };

export const join = (left: string, op: Op, right: string) =>
  op === "mod" ? `${left} mod ${right}` : `${left}${op}${right}`;

/** Every operation in its own parentheses. */
export const printFull = (t: Tree): string =>
  typeof t === "number" ? String(t) : `(${join(printFull(t.left), t.op, printFull(t.right))})`;

/** Whether `child` needs parentheses as an operand of `parent`, by the usual order of operations. */
export function needsParens(parent: Op, child: Op, side: "left" | "right"): boolean {
  // "5+10 mod 3" is read both ways, so mod always keeps its parentheses.
  if (child === "mod") return true;
  if (LEVEL[child] !== LEVEL[parent]) return LEVEL[child] < LEVEL[parent];
  if (parent === "^") return side === "left";
  return side === "right" && parent !== "+" && parent !== "*";
}

/** Only the parentheses that are needed. */
export function printMinimal(t: Tree): string {
  if (typeof t === "number") return String(t);
  const side = (child: Tree, which: "left" | "right") => {
    const text = printMinimal(child);
    return typeof child !== "number" && needsParens(t.op, child.op, which) ? `(${text})` : text;
  };
  return join(side(t.left, "left"), t.op, side(t.right, "right"));
}

export const toPersianDigits = (text: string) =>
  text.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!);
