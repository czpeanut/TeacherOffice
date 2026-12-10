import { describe, expect, it } from 'vitest';
import { ommlToLatex } from './ommlToLatex.js';

const r = (t: string) => `<m:r><m:t>${t}</m:t></m:r>`;
const om = (inner: string) => `<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">${inner}</m:oMath>`;

describe('ommlToLatex', () => {
  it('converts fractions to \\dfrac (Taiwan convention)', () => {
    expect(ommlToLatex(om(`<m:f><m:num>${r('1')}</m:num><m:den>${r('2')}</m:den></m:f>`))).toBe('\\dfrac{1}{2}');
  });

  it('keeps linear fractions linear', () => {
    const xml = om(`<m:f><m:fPr><m:type m:val="lin"/></m:fPr><m:num>${r('a')}</m:num><m:den>${r('b')}</m:den></m:f>`);
    expect(ommlToLatex(xml)).toBe('a/b');
  });

  it('converts scripts, radicals and nth roots', () => {
    expect(ommlToLatex(om(`<m:sSup><m:e>${r('x')}</m:e><m:sup>${r('2')}</m:sup></m:sSup>${r('+')}<m:sSub><m:e>${r('a')}</m:e><m:sub>${r('n')}</m:sub></m:sSub>`))).toBe('x^{2}+a_{n}');
    expect(ommlToLatex(om(`<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e><m:sSup><m:e>${r('b')}</m:e><m:sup>${r('2')}</m:sup></m:sSup>${r('-4ac')}</m:e></m:rad>`))).toBe('\\sqrt{b^{2}-4ac}');
    expect(ommlToLatex(om(`<m:rad><m:deg>${r('3')}</m:deg><m:e>${r('8')}</m:e></m:rad>`))).toBe('\\sqrt[3]{8}');
  });

  it('wraps multi-token bases in braces', () => {
    expect(ommlToLatex(om(`<m:sSup><m:e><m:d><m:e>${r('a+b')}</m:e></m:d></m:e><m:sup>${r('2')}</m:sup></m:sSup>`))).toBe('{\\left( a+b \\right)}^{2}');
  });

  it('converts delimiters, absolute values and piecewise braces', () => {
    const abs = om(`<m:d><m:dPr><m:begChr m:val="|"/><m:endChr m:val="|"/></m:dPr><m:e>${r('x')}</m:e></m:d>`);
    expect(ommlToLatex(abs)).toBe('\\left| x \\right|');
    const cases = om(
      `<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val=""/></m:dPr><m:e><m:eqArr><m:e>${r('x+y=3')}</m:e><m:e>${r('x-y=1')}</m:e></m:eqArr></m:e></m:d>`,
    );
    expect(ommlToLatex(cases)).toBe('\\begin{cases} x+y=3 \\\\ x-y=1 \\end{cases}');
  });

  it('converts n-ary operators with limits', () => {
    const sum = om(`<m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${r('k=1')}</m:sub><m:sup>${r('n')}</m:sup><m:e>${r('k')}</m:e></m:nary>`);
    expect(ommlToLatex(sum)).toBe('\\sum_{k=1}^{n} k');
    const integral = om(`<m:nary><m:sub>${r('0')}</m:sub><m:sup>${r('1')}</m:sup><m:e>${r('x')}</m:e></m:nary>`);
    expect(ommlToLatex(integral)).toBe('\\int_{0}^{1} x');
  });

  it('converts functions, limits and accents', () => {
    expect(ommlToLatex(om(`<m:func><m:fName>${r('sin')}</m:fName><m:e>${r('θ')}</m:e></m:func>`))).toBe('\\sin \\theta');
    const lim = om(`<m:func><m:fName><m:limLow><m:e>${r('lim')}</m:e><m:lim>${r('x→0')}</m:lim></m:limLow></m:fName><m:e>${r('f')}</m:e></m:func>`);
    expect(ommlToLatex(lim)).toBe('\\lim_{x\\rightarrow 0} f');
    const vec = om(`<m:acc><m:accPr><m:chr m:val="\u20d7"/></m:accPr><m:e>${r('AB')}</m:e></m:acc>`);
    expect(ommlToLatex(vec)).toBe('\\overrightarrow{AB}');
    const seg = om(`<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>${r('AB')}</m:e></m:bar>`);
    expect(ommlToLatex(seg)).toBe('\\overline{AB}');
  });

  it('maps Taiwan geometry symbols and escapes specials', () => {
    expect(ommlToLatex(om(r('∠A=30°, L₁∥L₂')))).toContain('\\angle A=30^{\\circ}');
    expect(ommlToLatex(om(r('AB∥CD')))).toBe('AB\\parallel CD');
    expect(ommlToLatex(om(r('△ABC≅△DEF')))).toBe('\\triangle ABC\\cong \\triangle DEF');
    expect(ommlToLatex(om(r('50%')))).toBe('50\\%');
    expect(ommlToLatex(om(r('a &lt; b')))).toBe('a < b');
  });

  it('wraps CJK text in \\text{}', () => {
    expect(ommlToLatex(om(r('面積=長×寬')))).toBe('\\text{面積}=\\text{長}\\times \\text{寬}');
  });

  it('converts matrices', () => {
    const m = om(`<m:m><m:mr><m:e>${r('1')}</m:e><m:e>${r('2')}</m:e></m:mr><m:mr><m:e>${r('3')}</m:e><m:e>${r('4')}</m:e></m:mr></m:m>`);
    expect(ommlToLatex(m)).toBe('\\begin{matrix} 1 & 2 \\\\ 3 & 4 \\end{matrix}');
  });
});
