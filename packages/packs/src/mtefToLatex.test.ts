import { readFileSync } from 'node:fs';
import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { TAIWAN_KATEX_MACROS } from '@lectern/math';
import { mathTypeOleToLatex } from './mtefToLatex.js';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../test-fixtures/mathtype/${name}`, import.meta.url)));

const EXPECTED: Record<string, string> = {
  // MathType 5+ (MTEF v5)
  'equation2.bin': '\\dfrac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}',
  'equation13.bin': '(a+b)^{c}+[d+f]^{4}+{}_{b}^{a}c+{}_{e}^{d}f+\\left( g-h \\right)^{i}+j_{k}+{}_{l}m+{}^{n}o+p^{r}',
  'cases.bin':
    'P_{x}=r\\dfrac{\\sum_{y=1:N} Y_{y}}{N}-Y_{x}=\\begin{cases}r\\dfrac{\\sum_{s_{y}=C} Y_{y}}{N}-Y_{x}\\text{ if }s_{x}=C \\\\ r\\dfrac{\\sum_{s_{y}=C} Y_{y}}{N}\\text{ if }s_{x}=D\\end{cases}',
  // Equation Editor 3.0 (MTEF v3): scripts written as size changes + nudges, extra EMBELL byte
  'eqn3-sqrt.bin': '\\sigma_{t}=\\sqrt{\\sigma_{R}^{2}+\\sigma_{P}^{2}}',
  'eqn3-pile.bin': '\\begin{array}{l}a+c+\\sqrt{b^{2}+f^{2}} \\\\ +\\sqrt{(a-c-f)^{2}+b^{2}}\\end{array}',
  'eqn3-lim_embell.bin':
    'A=\\lim_{\\begin{array}{c}n\\rightarrow\\infty \\\\ \\Delta x_{k}\\rightarrow 0\\end{array}}\\sum_{k=1}^{n} f(\\tilde{x}_{k})\\Delta x_{k}',
};

describe('MathType OLE (MTEF) to LaTeX', () => {
  for (const [file, latex] of Object.entries(EXPECTED)) {
    it(`converts ${file}`, () => {
      expect(mathTypeOleToLatex(fixture(file))).toBe(latex);
    });
  }

  it('maps integral variations to single, double, triple and contour integrals', () => {
    const latex = mathTypeOleToLatex(fixture('integrals.bin')) ?? '';
    for (const op of ['\\int_{c}^{a} b', '\\iint_{b} a', '\\iiint_{b} a', '\\oint_{b} a', '\\oiint_{b} a']) {
      expect(latex).toContain(op);
    }
  });

  it('produces LaTeX that KaTeX renders', () => {
    for (const file of [...Object.keys(EXPECTED), 'integrals.bin']) {
      const latex = mathTypeOleToLatex(fixture(file)) ?? '';
      expect(() => katex.renderToString(latex, { throwOnError: true, macros: { ...TAIWAN_KATEX_MACROS } })).not.toThrow();
    }
  });

  it('returns null for data that is not a MathType object', () => {
    expect(mathTypeOleToLatex(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
