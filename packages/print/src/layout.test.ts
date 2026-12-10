import { describe, expect, it } from 'vitest';
import { layoutBlocks } from './layout.js';

const pos = (r: ReturnType<typeof layoutBlocks>) =>
  r.placements.map((p) => (p ? `${p.page}:${p.col}:${p.y}${p.span ? 's' : ''}` : 'br'));

describe('layoutBlocks', () => {
  it('single column: pushes a block that would cross the page bottom to the next page', () => {
    const r = layoutBlocks([{ h: 400 }, { h: 400 }, { h: 300 }], { bodyH: 1000, columns: 1 });
    expect(pos(r)).toEqual(['0:0:0', '0:0:400', '1:0:0']);
    expect(r.pageCount).toBe(2);
  });

  it('two columns: fills left column, then right column, then the next page', () => {
    const r = layoutBlocks([{ h: 600 }, { h: 600 }, { h: 600 }, { h: 100 }], { bodyH: 1000, columns: 2 });
    expect(pos(r)).toEqual(['0:0:0', '0:1:0', '1:0:0', '1:0:600']);
    expect(r.pageCount).toBe(2);
  });

  it('two columns: a spanning exam header starts a band; columns begin under it', () => {
    const r = layoutBlocks(
      [{ h: 150, span: true }, { h: 500 }, { h: 500 }, { h: 300 }],
      { bodyH: 1000, columns: 2 },
    );
    expect(pos(r)).toEqual(['0:0:0s', '0:0:150', '0:1:150', '0:1:650']);
  });

  it('two columns: a spanning title bar goes under the taller column or to a new page', () => {
    const r = layoutBlocks(
      [{ h: 300 }, { h: 300 }, { h: 100, span: true, keepWithNext: true }, { h: 200 }, { h: 900, span: true }],
      { bodyH: 1000, columns: 2 },
    );
    expect(pos(r)).toEqual(['0:0:0', '0:0:300', '0:0:600s', '0:0:700', '1:0:0s']);
  });

  it('keeps headings with the following block', () => {
    const r = layoutBlocks([{ h: 850 }, { h: 50, keepWithNext: true }, { h: 200 }], { bodyH: 1000, columns: 1 });
    expect(pos(r)).toEqual(['0:0:0', '1:0:0', '1:0:50']);
  });

  it('honours forced page breaks without creating empty pages', () => {
    const r = layoutBlocks([{ pageBreak: true, h: 0 }, { h: 100 }, { pageBreak: true, h: 0 }, { h: 100 }], {
      bodyH: 1000,
      columns: 2,
    });
    expect(pos(r)).toEqual(['br', '0:0:0', 'br', '1:0:0']);
    expect(r.pageCount).toBe(2);
  });

  it('lets an unsplittable block taller than a page overflow and resumes after its tail', () => {
    const r = layoutBlocks([{ h: 100 }, { h: 2500 }, { h: 100 }], { bodyH: 1000, columns: 1 });
    expect(pos(r)).toEqual(['0:0:0', '1:0:0', '3:0:500']);
    expect(r.pageCount).toBe(4);
  });

  it('is self-contained so it can be injected into the preview iframe', () => {
    const fn = new Function(`return (${layoutBlocks.toString()});`)() as typeof layoutBlocks;
    expect(pos(fn([{ h: 600 }, { h: 600 }], { bodyH: 1000, columns: 2 }))).toEqual(['0:0:0', '0:1:0']);
  });
});
