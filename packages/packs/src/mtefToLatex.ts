/**
 * MathType / Equation Editor 3.0 (MTEF v3 and v5) to LaTeX.
 *
 * Word stores these equations as OLE objects (word/embeddings/oleObjectN.bin, a CFB container);
 * the "Equation Native" stream holds a 28-byte header followed by MTEF binary records.
 * Output follows the same Taiwan conventions as ommlToLatex (\dfrac, \parallel, \overrightarrow).
 */
import CFB from 'cfb';
import { CHAR_MAP, CJK, KNOWN_FUNCTIONS, NARY } from './ommlToLatex.js';

// ---------------------------------------------------------------------------------------------
// Record tree

type MNode =
  | { k: 'line'; items: MNode[] }
  | { k: 'char'; tf: number; code: number; embell: number[]; funcStart: boolean; dy: number }
  | { k: 'tmpl'; sel: number; varn: number; items: MNode[] }
  | { k: 'pile'; halign: number; lines: MNode[] }
  | { k: 'matrix'; rows: number; cols: number; cells: MNode[] }
  | { k: 'embell'; emb: number }
  /** Size change (FULL/SUB/SUB2/SYM/SUBSYM or SIZE); Equation Editor 3.0 writes scripts this way. */
  | { k: 'size'; small: boolean };

const LINE = 1;
const CHAR = 2;
const TMPL = 3;
const PILE = 4;
const MATRIX = 5;
const EMBELL = 6;
const RULER = 7;
const FONT_STYLE_DEF = 8; // v3: FONT
const SIZE = 9;
const COLOR = 15;
const COLOR_DEF = 16;
const FONT_DEF = 17;
const EQN_PREFS = 18;
const ENCODING_DEF = 19;

const OPT_NUDGE = 0x08;

class MtefReader {
  pos = 0;
  constructor(
    private readonly b: Uint8Array,
    readonly version: number,
  ) {}

  u8(): number {
    if (this.pos >= this.b.length) throw new Error('MTEF: unexpected end of data');
    return this.b[this.pos++];
  }

  u16(): number {
    const lo = this.u8();
    return lo | (this.u8() << 8);
  }

  cstr(): string {
    let s = '';
    for (let c = this.u8(); c !== 0; c = this.u8()) s += String.fromCharCode(c);
    return s;
  }

  skip(n: number) {
    this.pos += n;
  }

  /** Reads a nudge and returns its vertical offset (negative = raised). */
  nudge(): number {
    const dx = this.u8();
    const dy = this.u8();
    if (dx === 128 && dy === 128) {
      this.u16();
      return (this.u16() << 16) >> 16;
    }
    return dy - 128;
  }

  ruler() {
    const n = this.u8();
    this.skip(n * 3);
  }

  /** Reads one record tag; returns [type, options] (v3 packs options in the tag's high nibble). */
  tag(): [number, number] {
    const t = this.u8();
    if (this.version < 5) return [t & 0x0f, t >> 4];
    return [t, -1];
  }

  options(fromTag: number): number {
    return this.version < 5 ? fromTag : this.u8();
  }

  /** Reads records until END; returns the meaningful nodes. */
  list(): MNode[] {
    const out: MNode[] = [];
    for (;;) {
      const [type, tagOpts] = this.tag();
      if (type === 0) return out;
      const node = this.record(type, tagOpts);
      if (node) out.push(node);
    }
  }

  record(type: number, tagOpts: number): MNode | null {
    const v5 = this.version >= 5;
    switch (type) {
      case LINE: {
        const o = this.options(tagOpts);
        if (o & OPT_NUDGE) this.nudge();
        if (o & 0x04) this.u16(); // line spacing
        if (o & 0x02) this.ruler();
        if (o & 0x01) return { k: 'line', items: [] }; // null (placeholder) line
        return { k: 'line', items: this.list() };
      }
      case CHAR: {
        const o = this.options(tagOpts);
        const dy = o & OPT_NUDGE ? this.nudge() : 0;
        const tf = ((this.u8() << 24) >> 24) + 128;
        let code = 0;
        let embellFlag: boolean;
        let funcStart = false;
        if (v5) {
          if (!(o & 0x20)) code = this.u16();
          if (o & 0x04) this.u8();
          else if (o & 0x10) this.u16();
          embellFlag = Boolean(o & 0x01);
          funcStart = Boolean(o & 0x02);
        } else {
          code = this.u16();
          embellFlag = Boolean(o & 0x02);
        }
        const embell: number[] = [];
        if (embellFlag) {
          for (const e of this.list()) if (e.k === 'embell') embell.push(e.emb);
        }
        return { k: 'char', tf, code, embell, funcStart, dy };
      }
      case TMPL: {
        const o = this.options(tagOpts);
        if (o & OPT_NUDGE) this.nudge();
        const sel = this.u8();
        let varn = this.u8();
        if (v5 && varn & 0x80) varn = (varn & 0x7f) | (this.u8() << 7);
        this.u8(); // template-specific options
        return { k: 'tmpl', sel, varn, items: this.list() };
      }
      case PILE: {
        const o = this.options(tagOpts);
        if (o & OPT_NUDGE) this.nudge();
        const halign = this.u8();
        this.u8(); // valign
        if (o & 0x02) this.ruler();
        return { k: 'pile', halign, lines: this.list() };
      }
      case MATRIX: {
        const o = this.options(tagOpts);
        if (o & OPT_NUDGE) this.nudge();
        this.skip(3); // valign, h_just, v_just
        const rows = this.u8();
        const cols = this.u8();
        this.skip(Math.ceil(((rows + 1) * 2) / 8) + Math.ceil(((cols + 1) * 2) / 8));
        return { k: 'matrix', rows, cols, cells: this.list() };
      }
      case EMBELL: {
        const o = this.options(tagOpts);
        if (o & OPT_NUDGE) this.nudge();
        const emb = this.u8();
        if (!v5) this.u8(); // Equation Editor 3.0 writes one extra byte after the embellishment
        return { k: 'embell', emb };
      }
      case RULER:
        this.ruler();
        return null;
      case FONT_STYLE_DEF:
        if (v5) {
          this.u8();
          this.u8();
        } else {
          this.u8(); // typeface
          this.u8(); // style
          this.cstr();
        }
        return null;
      case SIZE: {
        const sel = this.u8();
        if (sel === 101) {
          this.u16();
          return null;
        }
        if (sel === 100) {
          this.u8();
          this.u16();
          return null;
        }
        this.u8();
        return { k: 'size', small: sel === 1 || sel === 2 || sel === 4 };
      }
      case 10:
      case 11:
      case 12:
      case 13:
      case 14:
        // FULL / SUB / SUB2 / SYM / SUBSYM size shortcuts
        return { k: 'size', small: type === 11 || type === 12 || type === 14 };
      case COLOR:
        this.u8();
        return null;
      case COLOR_DEF: {
        const o = this.u8();
        this.skip((o & 0x01 ? 4 : 3) * 2);
        if (o & 0x04) this.cstr();
        return null;
      }
      case FONT_DEF:
        this.u8();
        this.cstr();
        return null;
      case EQN_PREFS:
        this.eqnPrefs();
        return null;
      case ENCODING_DEF:
        this.cstr();
        return null;
      default:
        if (v5 && type >= 100) {
          this.skip(this.u8());
          return null;
        }
        throw new Error(`MTEF: unknown record ${type}`);
    }
  }

  private eqnPrefs() {
    this.u8(); // options
    const dims = () => {
      const count = this.u8();
      let nibbles: number[] = [];
      const next = () => {
        if (nibbles.length === 0) {
          const byte = this.u8();
          nibbles = [byte >> 4, byte & 0x0f];
        }
        return nibbles.shift() as number;
      };
      for (let i = 0; i < count; i += 1) {
        next(); // unit
        while (next() !== 0x0f);
      }
    };
    dims(); // sizes
    dims(); // spaces
    const styles = this.u8();
    for (let i = 0; i < styles; i += 1) {
      if (this.u8() !== 0) this.u8();
    }
  }
}

/** Parses MTEF bytes (without the OLE header). */
export function parseMtef(bytes: Uint8Array): MNode[] {
  const version = bytes[0];
  if (version !== 3 && version !== 4 && version !== 5) throw new Error(`MTEF: unsupported version ${version}`);
  const r = new MtefReader(bytes, version);
  r.skip(5); // version, platform, product, product version, product subversion
  if (version >= 5) {
    r.cstr(); // application key, e.g. "DSMT6"
    r.u8(); // equation options (inline / display)
  }
  return r.list();
}

// ---------------------------------------------------------------------------------------------
// LaTeX generation

const TF_TEXT = 1;
const TF_FUNCTION = 2;
const TF_VECTOR = 7;
const TF_SPACE = 24;
const TF_MARKER = 23;

/** MathType private-use spaces (MTCode 0xEF00-0xEF08). */
function spaceFor(code: number): string {
  switch (code) {
    case 0xef00:
    case 0xef05:
      return '';
    case 0xef01:
    case 0xef08:
      return '\\,';
    case 0xef02:
      return '\\:';
    case 0xef03:
      return '\\;';
    case 0xef04:
      return '\\quad ';
    default:
      return '\\,';
  }
}

function charLatex(code: number): string {
  if (code === 0x20) return '\\ ';
  if (code >= 0xe000 && code <= 0xf8ff) return ''; // MathType private glyphs (fence pieces, markers)
  const ch = String.fromCodePoint(code);
  const mapped = CHAR_MAP[ch] ?? NARY[ch];
  if (mapped !== undefined) return mapped;
  if (ch === '&') return '\\&';
  return ch;
}

const EMBELL_WRAP: Record<number, (s: string) => string> = {
  2: (s) => `\\dot{${s}}`,
  3: (s) => `\\ddot{${s}}`,
  4: (s) => `\\dddot{${s}}`,
  5: (s) => `${s}'`,
  6: (s) => `${s}''`,
  7: (s) => `{}'${s}`,
  8: (s) => `\\tilde{${s}}`,
  9: (s) => `\\hat{${s}}`,
  10: (s) => `\\not ${s}`,
  11: (s) => `\\overrightarrow{${s}}`,
  12: (s) => `\\overleftarrow{${s}}`,
  13: (s) => `\\overleftrightarrow{${s}}`,
  14: (s) => `\\overrightharpoon{${s}}`,
  15: (s) => `\\overleftharpoon{${s}}`,
  17: (s) => `\\overline{${s}}`,
  18: (s) => `${s}'''`,
  19: (s) => `\\overparen{${s}}`,
  20: (s) => `\\undergroup{${s}}`,
  21: (s) => `\\cancel{${s}}`,
  22: (s) => `\\cancel{${s}}`,
  23: (s) => `\\bcancel{${s}}`,
  29: (s) => `\\underline{${s}}`,
  33: (s) => `\\underrightarrow{${s}}`,
  34: (s) => `\\underleftarrow{${s}}`,
  35: (s) => `\\underleftrightarrow{${s}}`,
};

/** Joins LaTeX pieces, inserting a space where a control word would swallow the next letter. */
function join(parts: string[]): string {
  let out = '';
  for (const p of parts) {
    if (!p) continue;
    if (/\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z0-9]/.test(p)) out += ' ';
    out += p;
  }
  return out;
}

/** True when a following _{}/^{} would have no base of its own (line start, or right after a script). */
function needsEmptyBase(parts: string[]): boolean {
  const last = parts.filter(Boolean).pop()?.trim();
  if (!last) return true;
  return /^[_^]/.test(last) || /[_^]\{(?:[^{}]|\{[^{}]*\})*\}$/.test(last);
}

interface Ctx {
  /** Inside a script or small slot: use \frac instead of \dfrac. */
  small: boolean;
}

const V5_FROM_V3: Record<number, number> = {
  8: 9, 9: 9, 10: 9, 11: 9, 12: 9, 13: 10, 14: 11, 16: 12, 17: 13, 18: 14, 19: 14, 20: 14,
  21: 15, 22: 15, 23: 15, 24: 15, 25: 15, 26: 15, 27: 24, 28: 24, 29: 16, 30: 16, 31: 17, 32: 17,
  33: 18, 34: 18, 35: 19, 36: 19, 37: 20, 38: 20, 39: 23, 40: 26, 41: 11, 42: 21, 43: 22, 45: 30,
  46: 31, 47: 31, 48: 37,
};

class LatexWriter {
  constructor(private readonly version: number) {}

  line(node: MNode | undefined, ctx: Ctx): string {
    if (!node) return '';
    if (node.k === 'line') return this.items(node.items, ctx);
    return this.items([node], ctx);
  }

  items(items: MNode[], ctx: Ctx): string {
    const parts: string[] = [];
    let text = '';
    let func = '';
    let small = false;
    let script = '';
    let scriptDir = '';
    const flushScript = () => {
      if (script) {
        if (needsEmptyBase(parts)) parts.push('{}');
        parts.push(`${scriptDir}{${script}}`);
      }
      script = '';
      scriptDir = '';
    };
    const flushText = () => {
      if (text) parts.push(`\\text{${text}}`);
      text = '';
    };
    const flushFunc = () => {
      if (func) parts.push(KNOWN_FUNCTIONS.has(func) ? `\\${func}` : `\\operatorname{${func}}`);
      func = '';
    };
    for (const n of items) {
      if (n.k === 'size') {
        small = n.small;
        if (!small) flushScript();
        continue;
      }
      // Equation Editor 3.0: a small character nudged up/down is a superscript/subscript.
      if (n.k === 'char' && small && (n.dy !== 0 || script)) {
        const dir = n.dy < 0 ? '^' : n.dy > 0 ? '_' : scriptDir;
        if (script && dir !== scriptDir) flushScript();
        flushText();
        flushFunc();
        scriptDir = dir;
        script += charLatex(n.code);
        continue;
      }
      flushScript();
      if (n.k === 'char') {
        const ch = n.code > 0 && n.code < 0xe000 ? String.fromCodePoint(n.code) : '';
        if (n.tf === TF_MARKER) continue;
        if (n.tf === TF_SPACE || (n.code >= 0xef00 && n.code <= 0xef08)) {
          flushText();
          flushFunc();
          parts.push(spaceFor(n.code));
          continue;
        }
        // Text-style runs and CJK characters go into \text{}.
        if (n.embell.length === 0 && ch && (CJK.test(ch) || (n.tf === TF_TEXT && /[\p{L}\p{N} ]/u.test(ch)))) {
          flushFunc();
          text += ch;
          continue;
        }
        flushText();
        if (n.tf === TF_FUNCTION && /[a-zA-Z]/.test(ch) && n.embell.length === 0) {
          if (n.funcStart) flushFunc();
          func += ch;
          continue;
        }
        flushFunc();
        let s = charLatex(n.code);
        if (n.tf === TF_VECTOR && /^[a-zA-Z]$/.test(s)) s = `\\mathbf{${s}}`;
        for (const e of n.embell) s = EMBELL_WRAP[e]?.(s) ?? s;
        parts.push(s);
        continue;
      }
      flushText();
      flushFunc();
      if (n.k === 'tmpl') {
        // Scripts attach to the previous element; give them an empty base at the start of a line.
        const sel = this.selector(n);
        // A script with no base, or following another script (prescripts), needs an empty base.
        if ((sel === 27 || sel === 28 || sel === 29) && needsEmptyBase(parts)) {
          parts.push('{}');
        }
        parts.push(this.tmpl(n, ctx));
      } else if (n.k === 'pile') parts.push(this.pile(n, ctx));
      else if (n.k === 'matrix') parts.push(this.matrix(n, ctx));
      else if (n.k === 'line') parts.push(`{${this.items(n.items, ctx)}}`);
    }
    flushScript();
    flushText();
    flushFunc();
    return join(parts);
  }

  pile(n: Extract<MNode, { k: 'pile' }>, ctx: Ctx, env?: string): string {
    const rows = n.lines.filter((l) => l.k === 'line' || l.k === 'pile').map((l) => this.line(l, ctx));
    if (rows.length === 1) return rows[0];
    if (env) return `\\begin{${env}}${rows.join(' \\\\ ')}\\end{${env}}`;
    const align = n.halign === 2 ? 'c' : n.halign === 3 ? 'r' : 'l';
    return `\\begin{array}{${align}}${rows.join(' \\\\ ')}\\end{array}`;
  }

  matrix(n: Extract<MNode, { k: 'matrix' }>, ctx: Ctx): string {
    const cells = n.cells.filter((c) => c.k === 'line' || c.k === 'pile').map((c) => this.line(c, ctx));
    const rows: string[] = [];
    for (let r = 0; r < n.rows; r += 1) rows.push(cells.slice(r * n.cols, (r + 1) * n.cols).join(' & '));
    return `\\begin{matrix}${rows.join(' \\\\ ')}\\end{matrix}`;
  }

  /** v5 selector numbering (v3 selectors are mapped onto it). */
  selector(n: Extract<MNode, { k: 'tmpl' }>): number {
    if (this.version >= 5) return n.sel;
    if (n.sel === 15 || n.sel === 44) return n.varn === 0 ? 28 : n.varn === 1 ? 27 : 29;
    return V5_FROM_V3[n.sel] ?? n.sel;
  }

  tmpl(n: Extract<MNode, { k: 'tmpl' }>, ctx: Ctx): string {
    const sel = this.selector(n);
    const slots = n.items.filter((i) => i.k === 'line' || i.k === 'pile' || i.k === 'matrix');
    const chars = n.items.filter((i): i is Extract<MNode, { k: 'char' }> => i.k === 'char');
    const small: Ctx = { small: true };
    const s = (i: number, c: Ctx = ctx) => this.line(slots[i], c);
    const v3 = this.version < 5;

    // Fences
    if (sel <= 8) {
      const pairs: Array<[string, string]> = [
        ['\\langle', '\\rangle'], ['(', ')'], ['\\{', '\\}'], ['[', ']'], ['|', '|'], ['\\|', '\\|'],
        ['\\lfloor', '\\rfloor'], ['\\lceil', '\\rceil'], ['[\\![', ']\\!]'],
      ];
      const [l, r] = pairs[sel];
      const hasL = v3 ? true : Boolean(n.varn & 0x01);
      const hasR = v3 ? sel !== 2 || chars.length > 1 : Boolean(n.varn & 0x02);
      const body = slots[0];
      // Left brace with a pile inside: a system of equations.
      if (sel === 2 && hasL && !hasR) {
        const pile = body?.k === 'line' && body.items.length === 1 && body.items[0].k === 'pile' ? body.items[0] : body?.k === 'pile' ? body : null;
        if (pile && pile.k === 'pile') return this.pile(pile, ctx, 'cases');
      }
      if (sel === 8) return `${hasL ? '[\\![' : ''}${s(0)}${hasR ? ']\\!]' : ''}`;
      return `\\left${hasL ? l : '.'} ${s(0)} \\right${hasR ? r : '.'}`;
    }
    switch (sel) {
      case 9: {
        const open = chars[0] ? charLatex(chars[0].code) || '(' : '(';
        const close = chars[1] ? charLatex(chars[1].code) || ')' : ')';
        return `\\left${open} ${s(0)} \\right${close}`;
      }
      case 10: {
        const index = s(1, small);
        return index ? `\\sqrt[${index}]{${s(0)}}` : `\\sqrt{${s(0)}}`;
      }
      case 11: {
        const num = s(0, small);
        const den = s(1, small);
        if (!v3 && n.varn & 0x02) return `{${num}}/{${den}}`;
        if (v3 && n.sel === 41) return `{${num}}/{${den}}`;
        return ctx.small || (!v3 && n.varn & 0x01) ? `\\frac{${num}}{${den}}` : `\\dfrac{${num}}{${den}}`;
      }
      case 12:
        return !v3 && n.varn & 0x01 ? `\\underline{\\underline{${s(0)}}}` : `\\underline{${s(0)}}`;
      case 13:
        return !v3 && n.varn & 0x01 ? `\\overline{\\overline{${s(0)}}}` : `\\overline{${s(0)}}`;
      case 14: {
        const top = s(0, small);
        const bottom = s(1, small);
        let arrow = '\\xrightarrow';
        if (!v3) {
          if (n.varn & 0x01 || n.varn & 0x02) arrow = '\\xrightleftharpoons';
          else if (n.varn & 0x10 && !(n.varn & 0x20)) arrow = '\\xleftarrow';
          else if (n.varn & 0x10 && n.varn & 0x20) arrow = '\\xleftrightarrow';
        } else if (n.sel === 18) arrow = '\\xleftarrow';
        else if (n.sel === 20) arrow = '\\xleftrightarrow';
        return `${arrow}${bottom ? `[${bottom}]` : ''}{${top}}`;
      }
      case 15:
      case 16:
      case 17:
      case 18:
      case 19:
      case 20:
      case 21:
      case 22: {
        const defaults: Record<number, string> = {
          15: '\\int', 16: '\\sum', 17: '\\prod', 18: '\\coprod', 19: '\\bigcup', 20: '\\bigcap', 21: '\\int', 22: '\\sum',
        };
        const opChar = chars.length > 0 ? String.fromCodePoint(chars[chars.length - 1].code) : '';
        let op = sel === 19 ? '\\bigcup' : sel === 20 ? '\\bigcap' : NARY[opChar] ?? (opChar ? charLatex(opChar.codePointAt(0) ?? 0) : '');
        // Integral glyphs repeat per sign and loops use private glyphs; the variation is authoritative.
        if (!op || sel === 15) {
          op = defaults[sel];
          if (sel === 15) {
            const count = v3 ? [1, 2, 3, 1, 2, 3][n.sel - 21] ?? 1 : n.varn & 0x03 || 1;
            const loop = v3 ? n.sel >= 24 : Boolean(n.varn & 0x0c);
            op = loop ? ['\\oint', '\\oiint', '\\oiiint'][count - 1] : ['\\int', '\\iint', '\\iiint'][count - 1];
          }
        }
        const lower = s(1, small);
        const upper = s(2, small);
        return join([op, lower ? `_{${lower}}` : '', upper ? `^{${upper}}` : '', ' ', s(0)]);
      }
      case 23: {
        const lower = s(1, small);
        const upper = s(2, small);
        return join([s(0), lower ? `_{${lower}}` : '', upper ? `^{${upper}}` : '']);
      }
      case 24:
      case 25: {
        const over = v3 ? n.sel === 27 : Boolean(n.varn & 0x01);
        const label = s(1, small);
        return over ? `\\overbrace{${s(0)}}${label ? `^{${label}}` : ''}` : `\\underbrace{${s(0)}}${label ? `_{${label}}` : ''}`;
      }
      case 26: {
        const quotient = s(1);
        const division = `\\overline{)\\,${s(0)}}`;
        return quotient ? `\\begin{array}{l}\\ \\ ${quotient}\\\\ ${division}\\end{array}` : division;
      }
      case 27:
      case 28:
      case 29: {
        const sub = s(0, small);
        const sup = s(1, small);
        const body = sel === 27 ? `_{${sub}}` : sel === 28 ? `^{${sup || sub}}` : `_{${sub}}^{${sup}}`;
        // tvSU_PRECEDES: prescripts attach to the following element.
        return !v3 && n.varn & 0x01 ? `{}${body}` : body;
      }
      case 30:
        return `\\left\\langle ${s(0)} \\middle| ${s(1)} \\right\\rangle`;
      case 31: {
        const body = s(0);
        if (v3) return n.sel === 46 ? `\\underrightarrow{${body}}` : `\\overrightarrow{${body}}`;
        const under = Boolean(n.varn & 0x04);
        const left = Boolean(n.varn & 0x01);
        const right = Boolean(n.varn & 0x02);
        const dir = left && right ? 'leftright' : left ? 'left' : 'right';
        if (n.varn & 0x08 && !under) return `\\over${dir === 'left' ? 'left' : 'right'}harpoon{${body}}`;
        return `\\${under ? 'under' : 'over'}${dir}arrow{${body}}`;
      }
      case 32:
        return `\\widetilde{${s(0)}}`;
      case 33:
        return `\\widehat{${s(0)}}`;
      case 34:
        return `\\overparen{${s(0)}}`;
      case 36:
        return `\\cancel{${s(0)}}`;
      case 37:
        return `\\boxed{${s(0)}}`;
      default:
        return join(slots.map((_, i) => s(i)));
    }
  }
}

/** Converts MTEF bytes (no OLE header) to LaTeX. */
export function mtefToLatex(bytes: Uint8Array): string {
  const nodes = parseMtef(bytes);
  const writer = new LatexWriter(bytes[0]);
  // The equation is normally a single top-level line: render its content without extra braces.
  const content = nodes.filter((n) => n.k !== 'size');
  const top = content.length === 1 && content[0].k === 'line' ? content[0].items : nodes;
  return writer
    .items(top, { small: false })
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extracts the MTEF payload from an "Equation Native" stream (skips its variable-size header). */
export function equationNativeToMtef(stream: Uint8Array): Uint8Array {
  const headerSize = stream[0] | (stream[1] << 8);
  return stream.subarray(headerSize > 0 && headerSize < stream.length ? headerSize : 28);
}

/** Reads a MathType OLE object (oleObjectN.bin) and returns its LaTeX, or null if it holds none. */
export function mathTypeOleToLatex(ole: Uint8Array): string | null {
  try {
    const cfb = CFB.read(ole, { type: 'buffer' });
    const entry = CFB.find(cfb, 'Equation Native') ?? cfb.FileIndex.find((f) => /equation native/i.test(f.name));
    const content = entry?.content;
    if (!content || content.length < 34) return null;
    const bytes = content instanceof Uint8Array ? content : Uint8Array.from(content as ArrayLike<number>);
    const latex = mtefToLatex(equationNativeToMtef(bytes));
    return latex || null;
  } catch {
    return null;
  }
}
