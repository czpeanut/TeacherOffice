import { describe, expect, it } from 'vitest';
import {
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
});
