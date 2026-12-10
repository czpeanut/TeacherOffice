/**
 * Word OMML (Office Math Markup Language, <m:oMath>) → LaTeX.
 * Pure string implementation so it runs identically in the browser and in Node (CLI / Vitest).
 * Output follows Taiwan handout conventions: \dfrac for fractions, \parallel (renders //), \overrightarrow for vectors.
 */

export interface XmlNode {
  n: string;
  a: Record<string, string>;
  c: XmlNode[];
  /** Text content for text nodes (n === '#text'). */
  t?: string;
}

const XML_TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const XML_ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function decodeXmlEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, ent: string) => {
    if (ent === 'amp') return '&';
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    const code = ent.startsWith('#x') ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });
}

/** Minimal well-formed XML parser (no DTD); returns a synthetic root whose children are the top-level nodes. */
export function parseXml(xml: string): XmlNode {
  const root: XmlNode = { n: '#root', a: {}, c: [] };
  const stack: XmlNode[] = [root];
  XML_TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = XML_TOKEN.exec(xml)) !== null) {
    const parent = stack[stack.length - 1];
    if (m[1] !== undefined) {
      parent.c.push({ n: '#text', a: {}, c: [], t: m[1] });
    } else if (m[3]) {
      if (m[2] === '/') {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const attrs: Record<string, string> = {};
      XML_ATTR.lastIndex = 0;
      let am: RegExpExecArray | null;
      while ((am = XML_ATTR.exec(m[4] ?? '')) !== null) {
        attrs[am[1]] = decodeXmlEntities(am[2] ?? am[3] ?? '');
      }
      const node: XmlNode = { n: m[3], a: attrs, c: [] };
      parent.c.push(node);
      if (m[5] !== '/') stack.push(node);
    } else if (m[6] !== undefined) {
      parent.c.push({ n: '#text', a: {}, c: [], t: decodeXmlEntities(m[6]) });
    }
  }
  return root;
}

function child(node: XmlNode | undefined, name: string): XmlNode | undefined {
  return node?.c.find((c) => c.n === name);
}

function children(node: XmlNode | undefined, name: string): XmlNode[] {
  return node ? node.c.filter((c) => c.n === name) : [];
}

/** Read `<x:prop m:val="..."/>` from a property node; returns undefined when the property is absent. */
function prop(pr: XmlNode | undefined, name: string): string | undefined {
  const p = child(pr, name);
  if (!p) return undefined;
  return p.a['m:val'] ?? p.a['w:val'] ?? p.a.val ?? '';
}

function isOn(value: string | undefined): boolean {
  return value !== undefined && value !== '0' && value !== 'off' && value !== 'false';
}

export const CHAR_MAP: Record<string, string> = {
  // Greek
  α: '\\alpha', β: '\\beta', γ: '\\gamma', δ: '\\delta', ε: '\\varepsilon', ϵ: '\\epsilon', ζ: '\\zeta',
  η: '\\eta', θ: '\\theta', ϑ: '\\vartheta', ι: '\\iota', κ: '\\kappa', λ: '\\lambda', μ: '\\mu', ν: '\\nu',
  ξ: '\\xi', π: '\\pi', ρ: '\\rho', σ: '\\sigma', ς: '\\varsigma', τ: '\\tau', υ: '\\upsilon', φ: '\\varphi',
  ϕ: '\\phi', χ: '\\chi', ψ: '\\psi', ω: '\\omega',
  Γ: '\\Gamma', Δ: '\\Delta', Θ: '\\Theta', Λ: '\\Lambda', Ξ: '\\Xi', Π: '\\Pi', Σ: '\\Sigma', Υ: '\\Upsilon',
  Φ: '\\Phi', Ψ: '\\Psi', Ω: '\\Omega',
  // Operators & relations
  '×': '\\times', '÷': '\\div', '±': '\\pm', '∓': '\\mp', '·': '\\cdot', '⋅': '\\cdot', '∗': '\\ast',
  '≤': '\\leq', '≦': '\\leqq', '≥': '\\geq', '≧': '\\geqq', '≠': '\\neq', '≈': '\\approx', '≒': '\\fallingdotseq',
  '≡': '\\equiv', '∼': '\\sim', '≅': '\\cong', '∝': '\\propto', '≪': '\\ll', '≫': '\\gg',
  '∞': '\\infty', '∠': '\\angle', '∡': '\\measuredangle', '△': '\\triangle', '▵': '\\triangle', '⊥': '\\perp',
  '∥': '\\parallel', '∦': '\\nparallel', '°': '^{\\circ}', '∘': '\\circ', '○': '\\circ', '⊙': '\\odot',
  '′': "'", '″': "''", '‴': "'''", '…': '\\ldots', '⋯': '\\cdots', '⋮': '\\vdots', '⋱': '\\ddots',
  '∈': '\\in', '∉': '\\notin', '∋': '\\ni', '⊂': '\\subset', '⊆': '\\subseteq', '⊄': '\\not\\subset',
  '⊃': '\\supset', '⊇': '\\supseteq', '∪': '\\cup', '∩': '\\cap', '∅': '\\varnothing', '∖': '\\setminus',
  '→': '\\rightarrow', '←': '\\leftarrow', '↔': '\\leftrightarrow', '⇒': '\\Rightarrow', '⇐': '\\Leftarrow',
  '⇔': '\\Leftrightarrow', '↑': '\\uparrow', '↓': '\\downarrow', '⇌': '\\rightleftharpoons', '⟶': '\\longrightarrow',
  '∴': '\\therefore', '∵': '\\because', '∀': '\\forall', '∃': '\\exists', '¬': '\\neg', '∧': '\\land', '∨': '\\lor',
  '∂': '\\partial', '∇': '\\nabla', '√': '\\surd', '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∮': '\\oint',
  'ℝ': '\\mathbb{R}', 'ℕ': '\\mathbb{N}', 'ℤ': '\\mathbb{Z}', 'ℚ': '\\mathbb{Q}', 'ℂ': '\\mathbb{C}', 'ℓ': '\\ell',
  '⌒': '\\frown', '□': '\\square', '■': '\\blacksquare', '⋄': '\\diamond',
  // Plain-text normalisation
  '−': '-', '–': '-', '∶': ':', '（': '(', '）': ')', '［': '[', '］': ']', '，': ',', '＝': '=', '＋': '+',
  '\u00a0': ' ', '\u2061': '', '\u2062': '', '\u2063': '', '\u2064': '', '\u200b': '',
  // LaTeX special characters
  '%': '\\%', '#': '\\#', $: '\\$', _: '\\_', '{': '\\{', '}': '\\}', '\\': '\\backslash', '~': '\\sim', '^': '\\wedge',
};

export const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff01-\uff60\u3000-\u303f]/;

/** Convert OMML run text to LaTeX, wrapping CJK in \text{} and escaping specials. */
export function mapMathText(text: string, inArray: boolean): string {
  let out = '';
  let cjk = '';
  const flushCjk = () => {
    if (cjk) out += `\\text{${cjk}}`;
    cjk = '';
  };
  for (const ch of Array.from(text)) {
    if (CHAR_MAP[ch] === undefined && CJK.test(ch)) {
      cjk += ch;
      continue;
    }
    flushCjk();
    if (ch === '&') {
      out += inArray ? '&' : '\\&';
      continue;
    }
    const mapped = CHAR_MAP[ch];
    if (mapped === undefined) out += ch;
    else out += /\\[a-zA-Z]+$/.test(mapped) ? `${mapped} ` : mapped;
  }
  flushCjk();
  return out;
}

export const KNOWN_FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'gcd', 'deg', 'dim', 'arg',
]);

const DELIMS: Record<string, string> = {
  '(': '(', ')': ')', '[': '[', ']': ']', '{': '\\{', '}': '\\}', '|': '|', '‖': '\\|',
  '⟨': '\\langle', '〈': '\\langle', '⟩': '\\rangle', '〉': '\\rangle', '⌊': '\\lfloor', '⌋': '\\rfloor',
  '⌈': '\\lceil', '⌉': '\\rceil', '': '.',
};

export const NARY: Record<string, string> = {
  '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint',
  '⋃': '\\bigcup', '⋂': '\\bigcap', '⋁': '\\bigvee', '⋀': '\\bigwedge',
};

const ACCENTS: Record<string, string> = {
  '\u0302': '\\hat', '^': '\\hat', '\u0303': '\\tilde', '~': '\\tilde', '\u0307': '\\dot', '\u0308': '\\ddot',
  '\u20d7': '\\overrightarrow', '→': '\\overrightarrow', '\u20d6': '\\overleftarrow', '\u20e1': '\\overleftrightarrow',
  '\u0305': '\\overline', '¯': '\\overline', '\u0304': '\\bar', '\u030c': '\\check', '\u0306': '\\breve',
  '\u0301': '\\acute', '\u0300': '\\grave', '⌢': '\\overparen', '⏜': '\\overparen', '\u0311': '\\overparen',
};

function delim(ch: string | undefined, fallback: string): string {
  const c = ch === undefined ? fallback : ch;
  return DELIMS[c] ?? c;
}

/** Wrap a converted expression in braces unless it is a single symbol or command. */
function group(latex: string): string {
  const s = latex.trim();
  if (Array.from(s).length === 1 || /^\\[a-zA-Z]+$/.test(s)) return s;
  return `{${s}}`;
}

interface Ctx {
  inArray: boolean;
}

function convChildren(node: XmlNode | undefined, ctx: Ctx): string {
  if (!node) return '';
  return node.c.map((c) => conv(c, ctx)).join('');
}

function conv(node: XmlNode, ctx: Ctx): string {
  switch (node.n) {
    case '#text':
      return '';
    case 'm:r': {
      const text = children(node, 'm:t')
        .map((t) => t.c.map((x) => x.t ?? '').join(''))
        .join('');
      const rPr = child(node, 'm:rPr');
      if (isOn(prop(rPr, 'm:nor')) && text.trim()) {
        return CJK.test(text) || /\s/.test(text) ? `\\text{${text}}` : `\\mathrm{${text}}`;
      }
      if (prop(rPr, 'm:sty') === 'p' && /^[A-Za-z]{2,}$/.test(text)) {
        return KNOWN_FUNCTIONS.has(text) ? `\\${text} ` : `\\mathrm{${text}}`;
      }
      return mapMathText(text, ctx.inArray);
    }
    case 'm:f': {
      const type = prop(child(node, 'm:fPr'), 'm:type');
      const num = convChildren(child(node, 'm:num'), ctx).trim();
      const den = convChildren(child(node, 'm:den'), ctx).trim();
      if (type === 'lin') return `${group(num)}/${group(den)}`;
      if (type === 'noBar') return `\\genfrac{}{}{0pt}{}{${num}}{${den}}`;
      return `\\dfrac{${num}}{${den}}`;
    }
    case 'm:sSup':
      return `${group(convChildren(child(node, 'm:e'), ctx))}^{${convChildren(child(node, 'm:sup'), ctx).trim()}}`;
    case 'm:sSub':
      return `${group(convChildren(child(node, 'm:e'), ctx))}_{${convChildren(child(node, 'm:sub'), ctx).trim()}}`;
    case 'm:sSubSup':
      return `${group(convChildren(child(node, 'm:e'), ctx))}_{${convChildren(child(node, 'm:sub'), ctx).trim()}}^{${convChildren(child(node, 'm:sup'), ctx).trim()}}`;
    case 'm:sPre':
      return `{}_{${convChildren(child(node, 'm:sub'), ctx).trim()}}^{${convChildren(child(node, 'm:sup'), ctx).trim()}}${group(convChildren(child(node, 'm:e'), ctx))}`;
    case 'm:rad': {
      const hide = isOn(prop(child(node, 'm:radPr'), 'm:degHide'));
      const deg = convChildren(child(node, 'm:deg'), ctx).trim();
      const e = convChildren(child(node, 'm:e'), ctx).trim();
      return !hide && deg ? `\\sqrt[${deg}]{${e}}` : `\\sqrt{${e}}`;
    }
    case 'm:d': {
      const pr = child(node, 'm:dPr');
      const beg = delim(prop(pr, 'm:begChr'), '(');
      const end = delim(prop(pr, 'm:endChr'), ')');
      const sepRaw = prop(pr, 'm:sepChr');
      const sep = sepRaw === undefined ? '|' : (DELIMS[sepRaw] ?? sepRaw);
      const items = children(node, 'm:e').map((e) => convChildren(e, ctx).trim());
      const joined = items.join(sep === '|' ? ' \\mid ' : `${sep} `);
      if (beg === '\\{' && end === '.') {
        // Piecewise / system of equations: { with no closing delimiter → cases
        const inner = joined.replace(/\\begin\{aligned\}|\\end\{aligned\}/g, '').trim();
        return `\\begin{cases} ${inner} \\end{cases}`;
      }
      return `\\left${beg} ${joined} \\right${end}`;
    }
    case 'm:nary': {
      const pr = child(node, 'm:naryPr');
      const chr = prop(pr, 'm:chr') ?? '∫';
      const op = NARY[chr] ?? mapMathText(chr, false).trim();
      const sub = isOn(prop(pr, 'm:subHide')) ? '' : convChildren(child(node, 'm:sub'), ctx).trim();
      const sup = isOn(prop(pr, 'm:supHide')) ? '' : convChildren(child(node, 'm:sup'), ctx).trim();
      const e = convChildren(child(node, 'm:e'), ctx).trim();
      return `${op}${sub ? `_{${sub}}` : ''}${sup ? `^{${sup}}` : ''} ${e}`;
    }
    case 'm:func': {
      let fn = convChildren(child(node, 'm:fName'), ctx).trim();
      const plain = fn.replace(/^\\mathrm\{([A-Za-z]+)\}/, '$1');
      if (KNOWN_FUNCTIONS.has(plain)) fn = `\\${plain}`;
      else if (/^[A-Za-z]{2,}$/.test(fn) && KNOWN_FUNCTIONS.has(fn)) fn = `\\${fn}`;
      const e = convChildren(child(node, 'm:e'), ctx).trim();
      return `${fn} ${e}`;
    }
    case 'm:acc': {
      const chr = prop(child(node, 'm:accPr'), 'm:chr') ?? '\u0302';
      const cmd = ACCENTS[chr] ?? '\\hat';
      return `${cmd}{${convChildren(child(node, 'm:e'), ctx).trim()}}`;
    }
    case 'm:bar': {
      const pos = prop(child(node, 'm:barPr'), 'm:pos');
      const e = convChildren(child(node, 'm:e'), ctx).trim();
      return pos === 'top' ? `\\overline{${e}}` : `\\underline{${e}}`;
    }
    case 'm:groupChr': {
      const pr = child(node, 'm:groupChrPr');
      const chr = prop(pr, 'm:chr') ?? '⏟';
      const pos = prop(pr, 'm:pos') ?? 'bot';
      const e = convChildren(child(node, 'm:e'), ctx).trim();
      if (chr === '⏟') return `\\underbrace{${e}}`;
      if (chr === '⏞') return `\\overbrace{${e}}`;
      const sym = mapMathText(chr, false).trim();
      return pos === 'top' ? `\\overset{${sym}}{${e}}` : `\\underset{${sym}}{${e}}`;
    }
    case 'm:limLow':
    case 'm:limUpp': {
      const e = convChildren(child(node, 'm:e'), ctx).trim();
      const lim = convChildren(child(node, 'm:lim'), ctx).trim();
      if (node.n === 'm:limLow') {
        return /^\\(lim|max|min|sup|inf)$/.test(e) || e === 'lim' ? `\\${e.replace(/^\\/, '')}_{${lim}}` : `\\underset{${lim}}{${e}}`;
      }
      return `\\overset{${lim}}{${e}}`;
    }
    case 'm:eqArr': {
      const rows = children(node, 'm:e').map((e) => convChildren(e, { inArray: true }).trim());
      return `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`;
    }
    case 'm:m': {
      const rows = children(node, 'm:mr').map((mr) =>
        children(mr, 'm:e')
          .map((e) => convChildren(e, ctx).trim())
          .join(' & '),
      );
      return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
    }
    case 'm:borderBox':
      return `\\boxed{${convChildren(child(node, 'm:e'), ctx).trim()}}`;
    case 'm:phant':
      return isOn(prop(child(node, 'm:phantPr'), 'm:show')) ? convChildren(child(node, 'm:e'), ctx) : '';
    default:
      // Property bags (*Pr), Word run props and control props carry no math content.
      if (/Pr$/.test(node.n) || node.n === 'w:rPr') return '';
      // m:oMath, m:oMathPara, m:e, m:num, m:den, m:sup, m:sub, m:deg, m:lim, m:fName, m:box and unknown wrappers.
      return convChildren(node, ctx);
  }
}

function tidy(latex: string): string {
  return latex
    .replace(/[ \t]+/g, ' ')
    .replace(/ ([}^_)\]])/g, '$1')
    .replace(/\{ /g, '{')
    .trim();
}

/** Convert an already-parsed `<m:oMath>` (or any OMML subtree) to LaTeX. */
export function ommlNodeToLatex(node: XmlNode): string {
  return tidy(conv(node, { inArray: false }));
}

/** Convert an OMML XML fragment (e.g. `<m:oMath>…</m:oMath>`) to LaTeX. */
export function ommlToLatex(xml: string): string {
  return ommlNodeToLatex(parseXml(xml));
}
