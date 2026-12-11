// A small recursive descent evaluator. No eval(): Workers forbid it, and user
// input should never reach a JavaScript interpreter anyway.

export class CalcError extends Error {}

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "end" };

type Node = { value: number; percent?: boolean };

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
      if (c === "(") {
        const prev = tokens.at(-1);
        parens.push(prev?.type === "id" && Object.hasOwn(FUNCTIONS, prev.value));
      }
      if (c === ")") parens.pop();
      tokens.push({ type: "op", value: c });
      i++;
    } else {
      throw new CalcError(`Unexpected "${c}"`);
    }
  }

  tokens.push({ type: "end" });
  return tokens;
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

  parse(): number {
    const out = this.expression();
    if (this.peek().type !== "end") throw new CalcError("Unexpected input");
    return out;
  }

  private expression(): number {
    if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
    let total = this.term().value;
    for (;;) {
      const sign = this.take("+") ? 1 : this.take("-") ? -1 : 0;
      if (!sign) break;
      const next = this.term();
      // "200 + 10%" means ten percent of 200 on top, as on a pocket calculator.
      total += sign * (next.percent ? total * next.value : next.value);
    }
    this.depth--;
    return total;
  }

  private term(): Node {
    let node = this.factor();
    for (;;) {
      let value: number;
      if (this.take("*") || this.take("of")) {
        value = node.value * this.factor().value;
      } else if (this.take("/")) {
        const d = this.factor().value;
        if (d === 0) throw new CalcError("Division by zero");
        value = node.value / d;
      } else if (this.take("mod") || this.take("%")) {
        // A "%" that reaches this point sits between two operands.
        const d = this.factor().value;
        if (d === 0) throw new CalcError("Division by zero");
        value = node.value % d;
      } else if (this.startsOperand()) {
        value = node.value * this.factor().value;
      } else {
        return node;
      }
      node = { value };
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
      return { value: -inner.value, percent: inner.percent };
    }
    if (this.take("+")) return this.factor();
    return this.power();
  }

  private power(): Node {
    const base = this.postfix();
    if (!this.take("^")) return base;
    if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
    const exponent = this.factor().value;
    this.depth--;
    return { value: base.value ** exponent };
  }

  private postfix(): Node {
    let node: Node = { value: this.primary() };
    for (;;) {
      if (this.take("!")) {
        node = { value: factorial(node.value) };
      } else if (this.take("°") || this.takeWord("deg")) {
        node = { value: (node.value * Math.PI) / 180 };
      } else if (this.is("%") && !this.percentIsModulo()) {
        this.pos++;
        node = { value: node.value / 100, percent: true };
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

  private primary(): number {
    const token = this.peek();
    if (token.type === "num") {
      this.pos++;
      return token.value;
    }
    if (this.take("(")) {
      const value = this.expression();
      this.expect(")");
      return value;
    }
    if (this.take("√")) {
      if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
      const value = Math.sqrt(this.factor().value);
      this.depth--;
      return value;
    }
    if (token.type === "id") {
      this.pos++;
      if (Object.hasOwn(CONSTANTS, token.value)) return CONSTANTS[token.value]!;
      if (Object.hasOwn(FUNCTIONS, token.value)) return this.call(token.value);
      throw new CalcError(`Unknown name "${token.value}"`);
    }
    throw new CalcError("Incomplete expression");
  }

  private call(name: string): number {
    const { min, max, fn } = FUNCTIONS[name]!;
    // "sqrt 16" works without parentheses.
    if (!this.take("(")) {
      if (min > 1) throw new CalcError(`${name} needs parentheses`);
      if (++this.depth > MAX_DEPTH) throw new CalcError("Expression is nested too deeply");
      const value = fn([this.factor().value]);
      this.depth--;
      return value;
    }
    const args = [this.expression()];
    while (this.take(",")) args.push(this.expression());
    this.expect(")");
    if (args.length < min || args.length > max) throw new CalcError(`Wrong number of arguments for ${name}`);
    return fn(args);
  }
}

export function evaluate(input: string): number {
  if (input.length > MAX_LENGTH) throw new CalcError("Expression is too long");
  const result = new Parser(tokenize(normalize(input))).parse();
  if (Number.isNaN(result)) throw new CalcError("Not a real number");
  return result;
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
export function formatNumber(n: number, separators = true): string {
  if (n === Infinity) return "∞";
  if (n === -Infinity) return "-∞";
  if (Object.is(n, -0) || n === 0) return "0";

  // 15 significant digits hides artifacts such as 0.1 + 0.2 = 0.30000000000000004.
  const rounded = Number.isSafeInteger(n) ? n : Number(n.toPrecision(15));
  const abs = Math.abs(rounded);

  if (abs >= 1e21 || abs < 1e-9) {
    const [mantissa, exponent] = rounded.toExponential().split("e") as [string, string];
    const power = exponent.replace("+", "");
    return separators ? `${mantissa} × 10^${power}` : `${mantissa}e${power}`;
  }

  let text = String(rounded);
  // String() switches to exponent form below 1e-6.
  if (text.includes("e")) text = rounded.toFixed(20).replace(/\.?0+$/, "");
  if (!separators) return text;

  const [whole, fraction] = text.replace("-", "").split(".") as [string, string?];
  return `${rounded < 0 ? "-" : ""}${group(whole)}${fraction ? `.${fraction}` : ""}`;
}
