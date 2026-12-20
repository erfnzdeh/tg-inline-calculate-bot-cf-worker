// A small recursive descent evaluator. No eval(): Workers forbid it, and user
// input should never reach a JavaScript interpreter anyway.

export class CalcError extends Error {}

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string; call?: boolean }
  | { type: "end" };

/**
 * The structure of an expression, ignoring parentheses that change nothing:
 * two expressions with equal shapes are the same calculation.
 */
type Shape = {
  key: string;
  neg?: boolean;
  /** Parts of an unparenthesized sum or product, each starting with its operator. */
  terms?: string[];
  factors?: string[];
  /** Holds "+ 10%" or "mod", so a + (…) or a * (…) around it cannot be opened up. */
  rigid?: boolean;
};

type Node = { value: number; percent?: boolean; shape: Shape };

const keyOf = (s: Shape) => (s.neg ? "-" : "") + s.key;
const atom = (key: string): Shape => ({ key });

const MAX_LENGTH = 256;
const MAX_DEPTH = 100;

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  π: Math.PI,
  e: Math.E,
  tau: 2 * Math.PI,
  τ: 2 * Math.PI,
};

// Trig results like cos(pi/2) = 6e-17 are rounding noise, not answers.
const snap = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x);

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) throw new CalcError("Factorial needs a whole number ≥ 0");
  if (n > 170) return Infinity;
  let out = 1;
  for (let i = 2; i <= n; i++) out *= i;
  return out;
}

const unary = (fn: (x: number) => number) => ({ min: 1, max: 1, fn: (a: number[]) => fn(a[0]!) });

const FUNCTIONS: Record<string, { min: number; max: number; fn: (args: number[]) => number }> = {
  sin: unary((x) => snap(Math.sin(x))),
  cos: unary((x) => snap(Math.cos(x))),
  tan: unary((x) => {
    if (snap(Math.cos(x)) === 0) throw new CalcError("tan is undefined there");
    return snap(Math.tan(x));
  }),
  cot: unary((x) => {
    if (snap(Math.sin(x)) === 0) throw new CalcError("cot is undefined there");
    return snap(Math.cos(x) / Math.sin(x));
  }),
  asin: unary(Math.asin),
  acos: unary(Math.acos),
  atan: unary(Math.atan),
  sinh: unary(Math.sinh),
  cosh: unary(Math.cosh),
  tanh: unary(Math.tanh),
  sqrt: unary(Math.sqrt),
  cbrt: unary(Math.cbrt),
  abs: unary(Math.abs),
  exp: unary(Math.exp),
  ln: unary(Math.log),
  log: { min: 1, max: 2, fn: ([x, base]) => (base === undefined ? Math.log10(x!) : Math.log(x!) / Math.log(base)) },
  log10: unary(Math.log10),
  log2: unary(Math.log2),
  floor: unary(Math.floor),
  ceil: unary(Math.ceil),
  round: {
    min: 1,
    max: 2,
    fn: ([x, digits = 0]) => {
      const scale = 10 ** digits;
      return Math.round(x! * scale) / scale;
    },
  },
  fact: unary(factorial),
  min: { min: 1, max: Infinity, fn: (a) => Math.min(...a) },
  max: { min: 1, max: Infinity, fn: (a) => Math.max(...a) },
};

const ALIASES: Record<string, string> = {
  "×": "*", "·": "*", "∙": "*", "⋅": "*", "÷": "/", "−": "-", "–": "-", "—": "-",
  "٫": ".", "٬": "", "،": ",", "٪": "%",
  "²": "^2", "³": "^3",
};

/** Maps Persian/Arabic digits and typographic operators to plain ASCII. */
export function normalize(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[×·∙⋅÷−–—٫٬،٪²³]/g, (c) => ALIASES[c]!)
    .toLowerCase()
    .trim()
    .replace(/=+\s*$/, "")
    .trim();
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  // One entry per open paren: true when it opens a function's argument list,
  // where "," separates arguments and cannot group thousands.
  const parens: boolean[] = [];
  let i = 0;

  while (i < src.length) {
    const rest = src.slice(i);
    const c = src[i]!;
    let m: RegExpMatchArray | null;

    if (/\s/.test(c)) {
      i++;
    } else if ((m = rest.match(/^0x[0-9a-f]+|^0b[01]+/))) {
      tokens.push({ type: "num", value: Number(m[0]) });
      i += m[0].length;
    } else if (/[\d.]/.test(c)) {
      const grouped = parens.at(-1) ? null : rest.match(/^\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d*)?/);
      m = grouped ?? rest.match(/^(?:\d+(?:_\d+)*(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/);
      if (!m) throw new CalcError("Invalid number");
      tokens.push({ type: "num", value: Number(m[0].replace(/[,_]/g, "")) });
      i += m[0].length;
    } else if ((m = rest.match(/^(?:log10|log2|[a-z]+|π|τ)/))) {
      const word = m[0];
      if (word === "x") tokens.push({ type: "op", value: "*" });
      else if (word === "mod" || word === "of") tokens.push({ type: "op", value: word });
      else tokens.push({ type: "id", value: word });
      i += word.length;
    } else if (rest.startsWith("**")) {
      tokens.push({ type: "op", value: "^" });
      i += 2;
    } else if ("+-*/^%!(),√°".includes(c)) {
      const prev = tokens.at(-1);
      const call = c === "(" && prev?.type === "id" && Object.hasOwn(FUNCTIONS, prev.value);
      if (c === "(") parens.push(call);
      if (c === ")") parens.pop();
      tokens.push({ type: "op", value: c, call });
      i++;
    } else {
      throw new CalcError(`Unexpected "${c}"`);
    }
  }

  tokens.push({ type: "end" });
  return tokens;
}

/** a + (b + c) equals a + b + c; a - (b + c) does not. */
function addShape(left: Shape, op: string, right: Shape): Shape {
  const terms = left.terms && !left.neg ? [...left.terms] : [`+${keyOf(left)}`];
  const rigid = (left.terms && !left.neg && left.rigid) || op.endsWith("%");
  if (op === "+" && right.terms && !right.neg && !right.rigid) terms.push(...right.terms);
  else terms.push(op + keyOf(right));
  return { key: `[${terms.join(" ")}]`, terms, rigid };
}

/** a * (b / c) equals a * b / c; a / (b * c) does not. Signs of factors are pulled out front. */
function multiplyShape(left: Shape, op: "*" | "/" | "mod", right: Shape): Shape {
  if (op === "mod") {
    // Kept whole: -(10 mod 3) and (-10) mod 3 are different things in mathematics.
    const factors = [`*${keyOf(left)}`, `mod ${keyOf(right)}`];
    return { key: `{${factors.join(" ")}}`, factors, rigid: true };
  }
  const factors = left.factors ? [...left.factors] : [`*${left.key}`];
  if (op === "*" && right.factors && !right.rigid) factors.push(...right.factors);
  else factors.push(op + right.key);
  return {
    key: `{${factors.join(" ")}}`,
    neg: !!left.neg !== !!right.neg,
    factors,
    rigid: !!left.factors && left.rigid,
  };
}

class Parser {
  private pos = 0;
  private depth = 0;
  private tokens: Token[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)]!;
  }

  private is(value: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t.type === "op" && t.value === value;
  }

  private take(value: string): boolean {
    if (!this.is(value)) return false;
    this.pos++;
    return true;
  }

  private expect(value: string): void {
    // A missing ")" at the very end is forgiven: people are mid-typing.
    if (value === ")" && this.peek().type === "end") return;
    if (!this.take(value)) throw new CalcError(`Expected "${value}"`);
  }

  parse(): Node {
    const out = this.expression();
    if (this.peek().type !== "end") throw new CalcError("Unexpected input");
    return out;
  }

  private expression(): Node {
    if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
    const first = this.term();
    let total = first.value;
    let shape = first.shape;
    for (;;) {
      const sign = this.take("+") ? 1 : this.take("-") ? -1 : 0;
      if (!sign) break;
      const next = this.term();
      // "200 + 10%" means ten percent of 200 on top, as on a pocket calculator.
      total += sign * (next.percent ? total * next.value : next.value);
      shape = addShape(shape, (sign > 0 ? "+" : "-") + (next.percent ? "%" : ""), next.shape);
    }
    this.depth--;
    // The percent flag is dropped here, so "200 + (10%)" adds 0.1.
    return { value: total, shape };
  }

  private term(): Node {
    let node = this.factor();
    for (;;) {
      let op: "*" | "/" | "mod";
      if (this.take("*") || this.take("of")) op = "*";
      else if (this.take("/")) op = "/";
      // A "%" that reaches this point sits between two operands.
      else if (this.take("mod") || this.take("%")) op = "mod";
      else if (this.startsOperand()) op = "*";
      else return node;

      const next = this.factor();
      if (op !== "*" && next.value === 0) throw new CalcError("Division by zero");
      const value =
        op === "*" ? node.value * next.value : op === "/" ? node.value / next.value : node.value % next.value;
      node = { value, shape: multiplyShape(node.shape, op, next.shape) };
    }
  }

  // Implicit multiplication: 2(3), 2pi, (1+2)(3+4). Never before a bare number.
  private startsOperand(): boolean {
    return this.peek().type === "id" || this.is("(") || this.is("√");
  }

  private factor(): Node {
    if (this.take("-")) {
      if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
      const inner = this.factor();
      this.depth--;
      return { value: -inner.value, percent: inner.percent, shape: { ...inner.shape, neg: !inner.shape.neg } };
    }
    if (this.take("+")) return this.factor();
    return this.power();
  }

  private power(): Node {
    const base = this.postfix();
    if (!this.take("^")) return base;
    if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
    const exponent = this.factor();
    this.depth--;
    return {
      value: base.value ** exponent.value,
      shape: atom(`pow(${keyOf(base.shape)};${keyOf(exponent.shape)})`),
    };
  }

  private postfix(): Node {
    let node = this.primary();
    for (;;) {
      const key = keyOf(node.shape);
      if (this.take("!")) {
        node = { value: factorial(node.value), shape: atom(`fact(${key})`) };
      } else if (this.take("°") || this.takeWord("deg")) {
        node = { value: (node.value * Math.PI) / 180, shape: atom(`deg(${key})`) };
      } else if (this.is("%") && !this.percentIsModulo()) {
        this.pos++;
        node = { value: node.value / 100, percent: true, shape: atom(`percent(${key})`) };
      } else {
        return node;
      }
    }
  }

  private takeWord(word: string): boolean {
    const t = this.peek();
    if (t.type !== "id" || t.value !== word) return false;
    this.pos++;
    return true;
  }

  // "10 % 3" is a remainder; "50%" and "50% * 2" are percentages.
  private percentIsModulo(): boolean {
    const next = this.peek(1);
    return next.type === "num" || next.type === "id" || this.is("(", 1) || this.is("√", 1);
  }

  private primary(): Node {
    const token = this.peek();
    if (token.type === "num") {
      this.pos++;
      return { value: token.value, shape: atom(String(token.value)) };
    }
    if (this.take("(")) {
      const inner = this.expression();
      this.expect(")");
      return inner;
    }
    if (this.take("√")) {
      if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
      const inner = this.factor();
      this.depth--;
      return { value: Math.sqrt(inner.value), shape: atom(`sqrt(${keyOf(inner.shape)})`) };
    }
    if (token.type === "id") {
      this.pos++;
      if (Object.hasOwn(CONSTANTS, token.value)) {
        return { value: CONSTANTS[token.value]!, shape: atom(token.value) };
      }
      if (Object.hasOwn(FUNCTIONS, token.value)) return this.call(token.value);
      throw new CalcError(`Unknown name "${token.value}"`);
    }
    throw new CalcError("Incomplete expression");
  }

  private call(name: string): Node {
    const { min, max, fn } = FUNCTIONS[name]!;
    const apply = (args: Node[]): Node => ({
      value: fn(args.map((a) => a.value)),
      shape: atom(`${name}(${args.map((a) => keyOf(a.shape)).join(";")})`),
    });
    // "sqrt 16" works without parentheses.
    if (!this.take("(")) {
      if (min > 1) throw new CalcError(`${name} needs parentheses`);
      if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
      const arg = this.factor();
      this.depth--;
      return apply([arg]);
    }
    const args = [this.expression()];
    while (this.take(",")) args.push(this.expression());
    this.expect(")");
    if (args.length < min || args.length > max) throw new CalcError(`Wrong number of arguments for ${name}`);
    return apply(args);
  }
}

const parse = (input: string) => new Parser(tokenize(normalize(input))).parse();

export function evaluate(input: string): number {
  if (input.length > MAX_LENGTH) throw new CalcError("Expression is too long");
  const { value } = parse(input);
  if (Number.isNaN(value)) throw new CalcError("Not a real number");
  return value;
}

/**
 * Drops the parentheses that the order of operations makes unnecessary, and
 * closes the ones left open: "((2*2)+4" becomes "2*2+4". Everything else stays
 * as typed. The input must be a valid expression.
 *
 * A pair is dropped only when the shorter text parses to the same calculation
 * with the same result, so this can never change what an expression means.
 */
export function simplify(input: string): string {
  let text = input.trim();
  const opens: number[] = [];
  const pairs: { open: number; close: number; call: boolean }[] = [];
  const calls = tokenize(normalize(text)).flatMap((t) => (t.type === "op" && t.value === "(" ? [!!t.call] : []));
  const callAt = new Map<number, boolean>();
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") {
      callAt.set(i, calls[callAt.size]!);
      opens.push(i);
    } else if (text[i] === ")") {
      const open = opens.pop()!;
      pairs.push({ open, close: i, call: callAt.get(open)! });
    }
  }
  while (opens.length) {
    const open = opens.pop()!;
    pairs.push({ open, close: text.length, call: callAt.get(open)! });
    text += ")";
  }
  if (!pairs.some((p) => !p.call)) return text;

  const original = parse(text);
  const key = keyOf(original.shape);
  const result = formatNumber(original.value);

  // Innermost pairs come first. Dropped characters become "" so positions stay valid.
  const chars = text.split("");
  for (const { open, close, call } of pairs) {
    if (call) continue;
    const before = chars.slice(0, open).join("").trimEnd();
    const inside = chars.slice(open + 1, close).join("").trim();
    const after = chars.slice(close + 1).join("").trimStart();
    if (helpsReading(normalize(before), normalize(inside), normalize(after))) continue;

    const trial = [...chars];
    trial[open] = trial[close] = "";
    for (let i = open + 1; /^\s?$/.test(trial[i]!); i++) trial[i] = "";
    for (let i = close - 1; /^\s?$/.test(trial[i]!); i--) trial[i] = "";
    if (needsSpace(trial.slice(0, open).join(""), inside)) trial[open] = " ";
    if (needsSpace(inside, trial.slice(close + 1).join(""))) trial[close] = " ";
    try {
      const { value, shape } = parse(trial.join(""));
      if (keyOf(shape) === key && formatNumber(value) === result) chars.splice(0, chars.length, ...trial);
    } catch (error) {
      if (!(error instanceof CalcError)) throw error;
    }
  }
  return chars.join("").trim();
}

/** "10 mod(3)" needs a space once the parenthesis is gone; "3x(4)" does not. */
const needsSpace = (left: string, right: string) =>
  /[a-z]$/i.test(left) && /^[\p{L}\p{N}.]/u.test(right) && !(/(?:^|[^a-z])x$/i.test(left) && !/^\p{L}/u.test(right));

/** Parentheses this calculator could do without, but a person reading the message could not. */
function helpsReading(before: string, inside: string, after: string): boolean {
  // 2*(-3), never 2*-3
  if (/^[+-]/.test(inside) && before !== "" && !/[(,]$/.test(before)) return true;
  // √(2^3), since √2^3 reads as (√2)^3
  if (before.endsWith("√") && !/^[\w.πτ]+$/.test(inside)) return true;
  // (3!)!, since 3!! is usually the double factorial
  if (inside.endsWith("!") && after.startsWith("!")) return true;
  // (sin 2)*3, since sin 2*3 could be sin(2*3)
  const isBareCall = (t: Token, i: number, all: Token[]) => {
    const next = all[i + 1];
    return t.type === "id" && Object.hasOwn(FUNCTIONS, t.value) && !(next?.type === "op" && next.value === "(");
  };
  if (after !== "" && !/^[),]/.test(after) && tokenize(inside).some(isBareCall)) return true;
  // (6/2)(1+2), since 6/2(1+2) is read both ways
  return inside.includes("/") && /^(?!(?:mod|of|x)(?![a-z]))[a-zπτ(√]/.test(after);
}

/** True when there is nothing to compute, such as a lone "42". */
export function isBareNumber(input: string): boolean {
  try {
    const tokens = tokenize(normalize(input));
    return tokens.length === 2 && tokens[0]!.type === "num";
  } catch {
    return false;
  }
}

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Human readable form: thousands separators, no float noise, ×10^n when huge or tiny. */
export function formatNumber(n: number): string {
  if (n === Infinity) return "∞";
  if (n === -Infinity) return "-∞";
  if (Object.is(n, -0) || n === 0) return "0";

  // 15 significant digits hides artifacts such as 0.1 + 0.2 = 0.30000000000000004.
  const rounded = Number.isSafeInteger(n) ? n : Number(n.toPrecision(15));
  const abs = Math.abs(rounded);

  if (abs >= 1e21 || abs < 1e-9) {
    const [mantissa, exponent] = rounded.toExponential().split("e") as [string, string];
    const power = exponent.replace("+", "");
    return `${mantissa} × 10^${power}`;
  }

  let text = String(rounded);
  // String() switches to exponent form below 1e-6.
  if (text.includes("e")) text = rounded.toFixed(20).replace(/\.?0+$/, "");

  const [whole, fraction] = text.replace("-", "").split(".") as [string, string?];
  return `${rounded < 0 ? "-" : ""}${group(whole)}${fraction ? `.${fraction}` : ""}`;
}

/** Writes a formatted number in Persian: digits, decimal separator and thousands separator. */
const toPersian = (text: string) =>
  text.replace(/[\d.,]/g, (c) => (c === "." ? "٫" : c === "," ? "٬" : String.fromCharCode(0x06f0 + Number(c))));

/** The equation to send for a query: a tidy expression, and its result in the digits the person typed. */
export function solve(query: string): { expr: string; result: string } {
  const typed = query.trim().replace(/\s*=+$/, "");
  const result = formatNumber(evaluate(typed));
  return { expr: simplify(typed), result: /[۰-۹]/.test(typed) ? toPersian(result) : result };
}
