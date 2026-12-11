import { describe, expect, it } from 'vitest';
import katex from 'katex';
import {
  MATH_SHORTCUTS,
  expandMathShortcut,
  formatCopyableLatex,
  renderMathToHtml,
  TAIWAN_KATEX_MACROS,
} from './index.js';

describe('@lectern/math', () => {
  it('renders math and mhchem chemistry formulas via KaTeX', () => {
    const mathHtml = renderMathToHtml('\\dfrac{1}{2} + \\sqrt{3}');
    expect(mathHtml).toContain('katex');

    const chemHtml = renderMathToHtml('H2O + CO2 -> H2CO3', { chemistry: true });
    expect(chemHtml).toContain('katex');
  });

  it('defines Taiwan parallel macro and formats copyable dfrac LaTeX', () => {
    expect(TAIWAN_KATEX_MACROS['\\parallel']).toBeDefined();
    expect(formatCopyableLatex('\\frac{a}{b}')).toBe('$\\dfrac{a}{b}$');
    expect(expandMathShortcut('AB // CD')).toContain('\\parallel');
  });

  it('renders every Taiwan macro and shortcut without KaTeX errors', () => {
    const samples = [
      '\\arc{AB}',
      '\\overparen{AB}',
      '\\vec{AB}',
      'L_1 \\parallel L_2',
      '\\ang A + \\tri ABC',
      '30\\deg',
      ...MATH_SHORTCUTS.map((s) => s.latex.replace(/#0|#\?/g, 'x')),
    ];
    for (const latex of samples) {
      expect(() =>
        katex.renderToString(latex, { throwOnError: true, strict: false, macros: { ...TAIWAN_KATEX_MACROS } }),
      ).not.toThrow();
    }
  });
});

describe('mermaidToSvg SOP layout', () => {
  const code = 'flowchart TD\n Q["觀察"] --> A["甲"]\n Q --> B["乙"]\n A -->|"拆成整數"| C["丙"]';
  it('lays flowcharts out left to right by default and strips edge-label quotes', async () => {
    const { mermaidToSvg } = await import('./index.js');
    const svg = mermaidToSvg(code);
    const vb = svg.match(/viewBox="0 0 (\d+) (\d+)"/)!;
    expect(Number(vb[1])).toBeGreaterThan(Number(vb[2]));
    expect(svg).toContain('>拆成整數<');
    expect(svg).not.toContain('&quot;拆成整數');
    const td = mermaidToSvg(code, { direction: 'auto' }).match(/viewBox="0 0 (\d+) (\d+)"/)!;
    expect(Number(td[1])).toBeLessThan(Number(vb[1]));
  });
});
