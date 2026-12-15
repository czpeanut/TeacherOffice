import katex from 'katex';
import 'katex/contrib/mhchem';

/**
 * Taiwan math & science KaTeX macros (DEV_PLAN Section 7).
 * - \parallel -> slanted //
 * - \frac -> \dfrac by default in display-friendly Taiwan handouts
 * - \deg, \ang, \tri, \arc, \para shortcuts
 */
export const TAIWAN_KATEX_MACROS: Record<string, string> = {
  '\\parallel': '\\mathrel{/\\mkern-4mu/}',
  '\\para': '\\mathrel{/\\mkern-4mu/}',
  '\\deg': '^{\\circ}',
  '\\ang': '\\angle',
  '\\tri': '\\triangle',
  // KaTeX has no \overparen; map it to \overgroup so \arc and MathLive output render as 弧.
  '\\overparen': '\\overgroup{#1}',
  '\\arc': '\\overparen{#1}',
  '\\vec': '\\overrightarrow{#1}',
};

export interface MathShortcut {
  trigger: string;
  latex: string;
  label: string;
}

export const MATH_SHORTCUTS: MathShortcut[] = [
  { trigger: '/', latex: '\\dfrac{#0}{#?}', label: '分數 (\\dfrac)' },
  { trigger: 'sqrt', latex: '\\sqrt{#0}', label: '根號' },
  { trigger: 'deg', latex: '^{\\circ}', label: '度 (°)' },
  { trigger: '//', latex: '\\parallel', label: '平行 (//)' },
  { trigger: 'ang', latex: '\\angle ', label: '角 (∠)' },
  { trigger: 'tri', latex: '\\triangle ', label: '三角形 (△)' },
  { trigger: 'arc', latex: '\\overparen{#0}', label: '弧' },
  { trigger: 'vec', latex: '\\overrightarrow{#0}', label: '向量' },
  { trigger: 'ce', latex: '\\ce{#0}', label: '化學式 (mhchem)' },
];

export function renderMathToHtml(
  latex: string,
  options: { displayMode?: boolean; chemistry?: boolean } = {},
): string {
  const source = options.chemistry && !latex.trim().startsWith('\\ce')
    ? `\\ce{${latex}}`
    : latex;

  try {
    return katex.renderToString(source || '\\square', {
      displayMode: options.displayMode ?? false,
      throwOnError: false,
      strict: false,
      macros: TAIWAN_KATEX_MACROS,
    });
  } catch {
    return `<span class="text-rose-600 font-mono text-xs">${escapeHtml(latex)}</span>`;
  }
}

export function formatCopyableLatex(latex: string, displayMode = false): string {
  const normalized = latex.replace(/\\frac(?=\{)/g, '\\dfrac');
  return displayMode ? `$$${normalized}$$` : `$${normalized}$`;
}

export function expandMathShortcut(input: string): string {
  let out = input;
  out = out.replace(/(^|\s)\/\//g, '$1\\parallel');
  out = out.replace(/\bdeg\b/g, '^{\\circ}');
  out = out.replace(/\bang\b/g, '\\angle ');
  out = out.replace(/\btri\b/g, '\\triangle ');
  return out;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export { looksLikeMermaidFlowchart, mermaidToSvg } from './mermaidToSvg.js';
export { scopeSvgIds } from './svgIds.js';
