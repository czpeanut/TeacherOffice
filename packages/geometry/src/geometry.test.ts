import { describe, expect, it } from 'vitest';
import {
  applyState,
  circumcenterOf,
  compileExpression,
  compileTemplateText,
  ExprError,
  fitBBox,
  formatNumber,
  GEO_TEMPLATES,
  parseConstruction,
  validateConstruction,
  type ExprContext,
  type GeoConstruction,
} from './index.js';

const ctx = (values: Record<string, number>, x = 0): ExprContext => ({
  x,
  value: (id) => values[id],
  coord: () => 0,
  angle: () => 90,
  distance: () => 5,
});

describe('expression compiler', () => {
  it('handles precedence, power, unary minus and implicit multiplication', () => {
    const f = compileExpression('a x^2 + b x + c', { sliders: ['a', 'b', 'c'], allowX: true });
    expect(f(ctx({ a: 1, b: -2, c: -1 }, 3))).toBe(2);
    expect(compileExpression('-x^2', { allowX: true })(ctx({}, 3))).toBe(-9);
    expect(compileExpression('-b/(2a)', { sliders: ['a', 'b'] })(ctx({ a: 1, b: -2 }))).toBe(1);
    expect(compileExpression('2^3^2')(ctx({}))).toBe(512);
    expect(compileExpression('sqrt(16) + max(1, 4) + 2pi')(ctx({}))).toBeCloseTo(8 + 2 * Math.PI);
  });

  it('rejects unknown identifiers and code injection', () => {
    expect(() => compileExpression('alert(1)')).toThrow(ExprError);
    expect(() => compileExpression('x')).toThrow(ExprError);
    expect(() => compileExpression('constructor')).toThrow(ExprError);
    expect(() => compileExpression('1;2')).toThrow(ExprError);
    expect(() => compileExpression('X(Q)', { points: ['A'] })).toThrow(ExprError);
  });

  it('renders template text with live values', () => {
    const render = compileTemplateText('∠ = {ANG(A, B, C)}°，d = {DIST(A, B)}', { points: ['A', 'B', 'C'] });
    expect(render(ctx({}))).toBe('∠ = 90°，d = 5');
    expect(formatNumber(-0.0001)).toBe('0');
    expect(formatNumber(1.5)).toBe('1.5');
    expect(formatNumber(Infinity)).toBe('—');
  });
});

describe('construction', () => {
  it('all templates validate', () => {
    for (const tpl of GEO_TEMPLATES) {
      expect(validateConstruction(tpl.construction), tpl.id).toEqual([]);
    }
    expect(GEO_TEMPLATES.map((t) => t.id)).toEqual([
      'quadratic',
      'triangle-centers',
      'inscribed-angle',
      'transformations',
    ]);
  });

  it('reports missing, forward and wrongly typed references', () => {
    const bad = {
      version: 1,
      bbox: [-5, 5, 5, -5],
      elements: [
        { id: 'A', type: 'point', x: 0, y: 0 },
        { id: 's', type: 'segment', of: ['A', 'B'] },
        { id: 'B', type: 'point', x: 1, y: 'k' },
        { id: 'A', type: 'point', x: 2, y: 2 },
        { id: 'p', type: 'perpendicular', line: 'A', through: 'B' },
      ],
    };
    const errors = validateConstruction(bad);
    expect(errors.some((e) => e.includes('「B」不存在'))).toBe(true);
    expect(errors.some((e) => e.includes('未知的名稱「k」'))).toBe(true);
    expect(errors.some((e) => e.includes('重複'))).toBe(true);
    expect(errors.some((e) => e.includes('必須是直線'))).toBe(true);
    expect(() => parseConstruction('{')).toThrow('JSON 格式錯誤');
  });

  it('computes the circumcenter', () => {
    expect(circumcenterOf([0, 0], [4, 0], [0, 3])).toEqual([2, 1.5]);
    expect(circumcenterOf([0, 0], [1, 1], [2, 2]).every(Number.isNaN)).toBe(true);
  });

  it('fits bbox to the container aspect ratio', () => {
    expect(fitBBox([-5, 5, 5, -5], 400, 200)).toEqual([-10, 5, 10, -5]);
    expect(fitBBox([-5, 5, 5, -5], 200, 400)).toEqual([-5, 10, 5, -10]);
  });

  it('writes dragged points and sliders back, keeping identity when unchanged', () => {
    const c: GeoConstruction = JSON.parse(JSON.stringify(GEO_TEMPLATES[0].construction));
    expect(applyState(c, { points: {}, sliders: { a: 1 } })).toBe(c);
    const next = applyState(c, { points: { V: [9, 9] }, sliders: { a: 2.00049 } });
    expect(next).not.toBe(c);
    const a = next.elements.find((el) => el.id === 'a');
    expect(a && a.type === 'slider' ? a.value : null).toBe(2);
    // 相依點（算式座標）不會被覆寫
    const v = next.elements.find((el) => el.id === 'V');
    expect(v && v.type === 'point' ? v.x : null).toBe('-b/(2a)');
  });
});
