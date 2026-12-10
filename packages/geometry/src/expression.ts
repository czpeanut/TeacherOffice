/**
 * 安全的算式編譯器：只接受數字、四則運算、次方、括號、白名單函數與已知識別字，
 * 不使用 eval／new Function。支援隱式乘法（如 `2x`、`3(a+b)`）。
 */

export interface ExprContext {
  /** 自變數 x（函數圖形用） */
  x: number;
  /** 讀取滑桿數值 */
  value(id: string): number;
  /** 讀取點座標 */
  coord(id: string, axis: 'x' | 'y'): number;
  /** 三點夾角（度，0–180） */
  angle(a: string, b: string, c: string): number;
  /** 兩點距離 */
  distance(a: string, b: string): number;
}

export type CompiledExpr = (ctx: ExprContext) => number;

export class ExprError extends Error {}

const MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  /** 角度制三角函數 */
  sind: (d) => Math.sin((d * Math.PI) / 180),
  cosd: (d) => Math.cos((d * Math.PI) / 180),
  tand: (d) => Math.tan((d * Math.PI) / 180),
};

/** 需要元素 id 作為參數的函數 */
const REF_FUNCS = new Set(['X', 'Y', 'ANG', 'DIST']);

const CONSTANTS: Record<string, number> = { pi: Math.PI, PI: Math.PI, e: Math.E };

type Token =
  | { t: 'num'; v: number }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string };

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      tokens.push({ t: 'num', v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_Ͱ-Ͽ][A-Za-z0-9_Ͱ-Ͽ']*/.exec(src.slice(i));
    if (id) {
      tokens.push({ t: 'id', v: id[0] });
      i += id[0].length;
      continue;
    }
    if ('+-*/^(),'.includes(ch)) {
      tokens.push({ t: 'op', v: ch });
      i += 1;
      continue;
    }
    throw new ExprError(`無法辨識的字元「${ch}」`);
  }
  return tokens;
}

export interface CompileOptions {
  /** 可用的滑桿 id */
  sliders?: Iterable<string>;
  /** 可在 X()/Y()/ANG()/DIST() 中引用的點 id */
  points?: Iterable<string>;
  /** 是否允許自變數 x */
  allowX?: boolean;
}

export function compileExpression(src: string, options: CompileOptions = {}): CompiledExpr {
  const sliders = new Set(options.sliders ?? []);
  const points = new Set(options.points ?? []);
  const tokens = tokenize(src);
  let pos = 0;

  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.t === 'op' && peek()?.v === v;
  const expectOp = (v: string) => {
    if (!isOp(v)) throw new ExprError(`缺少「${v}」`);
    pos += 1;
  };

  const parseExpr = (): CompiledExpr => {
    let left = parseTerm();
    while (isOp('+') || isOp('-')) {
      const op = (tokens[pos++] as { v: string }).v;
      const l = left;
      const r = parseTerm();
      left = op === '+' ? (c) => l(c) + r(c) : (c) => l(c) - r(c);
    }
    return left;
  };

  const startsPrimary = () => {
    const tk = peek();
    return Boolean(tk && (tk.t === 'num' || tk.t === 'id' || (tk.t === 'op' && tk.v === '(')));
  };

  const parseTerm = (): CompiledExpr => {
    let left = parseUnary();
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = (tokens[pos++] as { v: string }).v;
        const l = left;
        const r = parseUnary();
        left = op === '*' ? (c) => l(c) * r(c) : (c) => l(c) / r(c);
      } else if (startsPrimary()) {
        const l = left;
        const r = parsePower();
        left = (c) => l(c) * r(c);
      } else {
        return left;
      }
    }
  };

  const parseUnary = (): CompiledExpr => {
    if (isOp('-')) {
      pos += 1;
      const inner = parseUnary();
      return (c) => -inner(c);
    }
    if (isOp('+')) {
      pos += 1;
      return parseUnary();
    }
    return parsePower();
  };

  const parsePower = (): CompiledExpr => {
    const base = parsePrimary();
    if (isOp('^')) {
      pos += 1;
      const exp = parseUnary();
      return (c) => Math.pow(base(c), exp(c));
    }
    return base;
  };

  const parseRefArgs = (count: number): string[] => {
    expectOp('(');
    const ids: string[] = [];
    for (let k = 0; k < count; k += 1) {
      const tk = tokens[pos++];
      if (!tk || tk.t !== 'id' || !points.has(tk.v)) {
        throw new ExprError('X()／Y()／ANG()／DIST() 內需填入點的代號');
      }
      ids.push(tk.v);
      if (k < count - 1) expectOp(',');
    }
    expectOp(')');
    return ids;
  };

  const parsePrimary = (): CompiledExpr => {
    const tk = tokens[pos++];
    if (!tk) throw new ExprError('算式不完整');
    if (tk.t === 'num') {
      const v = tk.v;
      return () => v;
    }
    if (tk.t === 'op') {
      if (tk.v !== '(') throw new ExprError(`多餘的「${tk.v}」`);
      const inner = parseExpr();
      expectOp(')');
      return inner;
    }
    const name = tk.v;
    if (REF_FUNCS.has(name)) {
      if (name === 'X' || name === 'Y') {
        const [id] = parseRefArgs(1);
        const axis = name === 'X' ? 'x' : 'y';
        return (c) => c.coord(id, axis);
      }
      if (name === 'ANG') {
        const [a, b, cc] = parseRefArgs(3);
        return (c) => c.angle(a, b, cc);
      }
      const [a, b] = parseRefArgs(2);
      return (c) => c.distance(a, b);
    }
    if (Object.hasOwn(MATH_FUNCS, name) && isOp('(')) {
      pos += 1;
      const args: CompiledExpr[] = [parseExpr()];
      while (isOp(',')) {
        pos += 1;
        args.push(parseExpr());
      }
      expectOp(')');
      const fn = MATH_FUNCS[name];
      return (c) => fn(...args.map((a) => a(c)));
    }
    if (name === 'x' && options.allowX) return (c) => c.x;
    if (sliders.has(name)) return (c) => c.value(name);
    if (Object.hasOwn(CONSTANTS, name)) {
      const v = CONSTANTS[name];
      return () => v;
    }
    throw new ExprError(`未知的名稱「${name}」`);
  };

  const result = parseExpr();
  if (pos < tokens.length) throw new ExprError('算式結尾有多餘內容');
  return result;
}

/** 將數字格式化為最多 2 位小數，去除多餘的 0 與 -0。 */
export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const fixed = value.toFixed(digits);
  const trimmed = fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
  return trimmed === '-0' ? '0' : trimmed;
}

/** 將含 `{算式}` 佔位的文字拆成靜態字串與即時算式。 */
export function compileTemplateText(
  text: string,
  options: CompileOptions,
): (ctx: ExprContext) => string {
  const parts: Array<string | CompiledExpr> = [];
  const regex = /\{([^{}]+)\}/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(compileExpression(match[1], options));
    last = regex.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return (ctx) => parts.map((p) => (typeof p === 'string' ? p : formatNumber(p(ctx)))).join('');
}
