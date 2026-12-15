import { describe, expect, it } from 'vitest';
import { scopeSvgIds } from './index.js';

const figure = (fill: string) =>
  `<svg viewBox="0 0 10 10"><defs><clipPath id="clip_1"><path d="M0 0H5V5Z"/></clipPath>` +
  `<marker id='arrow'/></defs><g clip-path="url(#clip_1)"><rect fill="${fill}" marker-end="url('#arrow')"/></g>` +
  `<use xlink:href="#clip_1"/><style>#arrow{fill:red}</style></svg>`;

describe('scopeSvgIds', () => {
  it('renames ids and every reference consistently', () => {
    const out = scopeSvgIds(figure('red'));
    const prefix = /data-svg-scope="([^"]+)"/.exec(out)?.[1];
    expect(prefix).toBeTruthy();
    expect(out).toContain(`id="${prefix}-clip_1"`);
    expect(out).toContain(`url(#${prefix}-clip_1)`);
    expect(out).toContain(`url('#${prefix}-arrow')`);
    expect(out).toContain(`xlink:href="#${prefix}-clip_1"`);
    expect(out).toContain(`#${prefix}-arrow{`);
    expect(out).not.toMatch(/["'(]#clip_1/);
  });

  it('gives different figures different prefixes and is stable and idempotent', () => {
    const a = scopeSvgIds(figure('red'));
    const b = scopeSvgIds(figure('blue'));
    expect(a).not.toBe(b);
    expect(a.match(/id="([^"]+)"/)?.[1]).not.toBe(b.match(/id="([^"]+)"/)?.[1]);
    expect(scopeSvgIds(figure('red'))).toBe(a);
    expect(scopeSvgIds(a)).toBe(a);
  });

  it('leaves SVGs without ids untouched', () => {
    const plain = '<svg viewBox="0 0 1 1"><rect/></svg>';
    expect(scopeSvgIds(plain)).toBe(plain);
  });
});
