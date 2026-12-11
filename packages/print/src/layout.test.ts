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

  it('never splits a table that fits in one column: it moves whole', () => {
    const r = layoutBlocks([{ h: 700 }, { h: 500, rows: [50, 150, 150, 150], head: 50 }], { bodyH: 1000, columns: 1 });
    expect(pos(r)).toEqual(['0:0:0', '1:0:0']);
    expect(r.placements[1]?.fragments).toBeUndefined();
  });

  it('splits a table taller than a page by rows and repeats the header', () => {
    const rows = [40, ...Array.from({ length: 30 }, () => 50)]; // 1540px
    const r = layoutBlocks([{ h: 600 }, { h: 1540, rows, head: 40 }, { h: 100 }], { bodyH: 1000, columns: 1 });
    const frags = r.placements[1]?.fragments ?? [];
    expect(frags.map((f) => [f.page, f.y, f.rowStart, f.rowEnd, f.repeatHead])).toEqual([
      [0, 600, 0, 8, false], // 40 + 7*50 = 390 ≤ 400
      [1, 0, 8, 27, true], // 40 head + 19*50 = 990
      [2, 0, 27, 31, true], // 40 + 4*50 = 240
    ]);
    expect(pos(r)[2]).toBe('2:0:240');
    expect(r.pageCount).toBe(3);
  });

  it('splits a tall table across the two exam columns before moving to the next page', () => {
    const rows = [40, ...Array.from({ length: 30 }, () => 50)];
    const r = layoutBlocks([{ h: 1540, rows, head: 40 }], { bodyH: 1000, columns: 2 });
    const frags = r.placements[0]?.fragments ?? [];
    expect(frags.map((f) => [f.page, f.col, f.rowStart, f.rowEnd])).toEqual([
      [0, 0, 0, 20],
      [0, 1, 20, 31],
    ]);
  });

  it('does not leave a lone header row at the bottom of a column', () => {
    const rows = [40, ...Array.from({ length: 30 }, () => 50)];
    const r = layoutBlocks([{ h: 920 }, { h: 1540, rows, head: 40 }], { bodyH: 1000, columns: 1 });
    expect(r.placements[1]?.fragments?.[0]).toMatchObject({ page: 1, y: 0, rowStart: 0 });
  });
});

describe('layoutBlocks pageStart', () => {
  it('starts a chapter title bar on a new page unless the page is empty', () => {
    const r = layoutBlocks(
      [{ h: 50, pageStart: true }, { h: 100 }, { h: 60, pageStart: true }, { h: 40 }],
      { bodyH: 1000, columns: 1 },
    );
    expect(r.placements.map((p) => p?.page)).toEqual([0, 0, 1, 1]);
    expect(r.placements[2]?.y).toBe(0);
    expect(r.pageCount).toBe(2);
  });
});
