/**
 * Shared page/column layout used by the editor (live pagination) and the print preview.
 *
 * Blocks are placed in reading order: page 1 left column → page 1 right column → page 2 left column …
 * A `span` block (exam header, title bar) runs across both columns and starts a new "band":
 * the columns below it begin at its bottom edge.
 *
 * IMPORTANT: this function must stay self-contained (no imports, no outer references) because the
 * print preview injects it into its iframe via `layoutBlocks.toString()`.
 */

/** Gap between the two exam columns in px (≈ 9mm, matches the print CSS column-gap). */
export const EXAM_COLUMN_GAP_PX = 34;

export interface LayoutBlockInput {
  /** Measured outer height in px (at column width, or full width for span blocks). */
  h: number;
  /** Runs across both columns (column-span: all). Ignored in single-column layout. */
  span?: boolean;
  /** Forced page break marker; occupies no space. */
  pageBreak?: boolean;
  /** Chapter title bar: always starts at the top of a new page (unless the page is still empty). */
  pageStart?: boolean;
  /** Heading-like block that must not be stranded at the bottom of a column. */
  keepWithNext?: boolean;
  /**
   * Row heights of a splittable table (sum ≈ h). Only used when the block is taller than a column:
   * shorter tables are never split, they move whole to the next column/page.
   */
  rows?: number[];
  /** Height of the header row (rows[0]) repeated at the top of each continuation fragment; 0 = none. */
  head?: number;
}

export interface LayoutFragment {
  page: number;
  col: number;
  y: number;
  /** Rows [rowStart, rowEnd) of the table shown in this fragment. */
  rowStart: number;
  rowEnd: number;
  /** A copy of the header row is drawn above this fragment's rows. */
  repeatHead: boolean;
}

export interface LayoutPlacement {
  page: number;
  /** 0 = left (or the only) column, 1 = right column. */
  col: number;
  /** Top offset inside the page body, px. */
  y: number;
  span: boolean;
  /** Present when a tall table was split across columns/pages. */
  fragments?: LayoutFragment[];
}

export interface LayoutResult {
  /** One entry per input block; null for page-break markers. */
  placements: Array<LayoutPlacement | null>;
  pageCount: number;
}

export interface LayoutOptions {
  /** Usable page body height, px. */
  bodyH: number;
  columns: 1 | 2;
}

export function layoutBlocks(blocks: LayoutBlockInput[], opts: LayoutOptions): LayoutResult {
  const H = opts.bodyH;
  const twoCol = opts.columns === 2;
  const placements: Array<LayoutPlacement | null> = [];
  let page = 0;
  let bandTop = 0;
  let colH = [0, 0];
  let col = 0;
  let pageHasContent = false;

  const newPage = () => {
    page += 1;
    bandTop = 0;
    colH = [0, 0];
    col = 0;
    pageHasContent = false;
  };

  const nextContentHeight = (i: number): number => {
    for (let j = i + 1; j < blocks.length; j += 1) {
      if (blocks[j].pageBreak) return 0;
      if (blocks[j].h > 0) return blocks[j].h;
    }
    return 0;
  };

  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b.pageBreak) {
      if (pageHasContent) newPage();
      placements.push(null);
      continue;
    }

    if (b.pageStart && pageHasContent) newPage();

    const h = Math.max(0, b.h);
    let need = h;
    if (b.keepWithNext) {
      const nh = nextContentHeight(i);
      if (h + nh <= H) need = h + nh;
    }
    const isSpan = twoCol && Boolean(b.span);

    if (isSpan) {
      let top = bandTop + Math.max(colH[0], colH[1]);
      if (top > 0 && top + need > H) {
        newPage();
        top = 0;
      }
      placements.push({ page, col: 0, y: top, span: true });
      bandTop = top + h;
      colH = [0, 0];
      col = 0;
      pageHasContent = pageHasContent || h > 0;
      continue;
    }

    let y = bandTop + colH[col];

    if (b.rows && b.rows.length > 1 && h > H - bandTop) {
      // Tall table: fill the current column, continue in the next column/page with the header repeated.
      const rows = b.rows;
      const headH = Math.max(0, b.head ?? 0);
      const fragments: LayoutFragment[] = [];
      let r = 0;
      let guard = 0;
      const advance = () => {
        if (twoCol && col === 0) {
          col = 1;
        } else {
          newPage();
        }
        y = bandTop + colH[col];
      };
      while (r < rows.length && guard < 10000) {
        guard += 1;
        const repeat = fragments.length > 0 && headH > 0;
        const avail = H - y - (repeat ? headH : 0);
        let end = r;
        let used = 0;
        while (end < rows.length && used + rows[end] <= avail) {
          used += rows[end];
          end += 1;
        }
        // Never leave the header row alone at the bottom of a column.
        const headerOnly = fragments.length === 0 && headH > 0 && end === 1 && rows.length > 1;
        if (end === r || headerOnly) {
          if (y > bandTop) {
            advance();
            continue;
          }
          if (end === r) {
            used = rows[r];
            end = r + 1;
          }
        }
        fragments.push({ page, col, y, rowStart: r, rowEnd: end, repeatHead: repeat });
        colH[col] = y - bandTop + (repeat ? headH : 0) + used;
        pageHasContent = true;
        r = end;
        if (r < rows.length) advance();
      }
      placements.push({ page: fragments[0].page, col: fragments[0].col, y: fragments[0].y, span: false, fragments });
      continue;
    }

    if (h > 0 && y > 0 && y + need > H) {
      if (twoCol && col === 0) {
        col = 1;
        y = bandTop + colH[1];
        if (y > 0 && y + need > H) {
          newPage();
          y = 0;
        }
      } else {
        newPage();
        y = 0;
      }
    }
    placements.push({ page, col, y, span: false });
    colH[col] += h;
    pageHasContent = pageHasContent || h > 0;

    // A block taller than a whole column overflows (only when it could not be split upstream).
    const end = bandTop + colH[col];
    if (end > H) {
      if (twoCol && col === 0) {
        // The overflowing block owns the left column; continue in the right column.
        col = 1;
      } else {
        const keepCol = col;
        const extraPages = Math.ceil(end / H) - 1;
        for (let k = 0; k < extraPages; k += 1) newPage();
        col = keepCol;
        colH[col] = end - extraPages * H;
        pageHasContent = true;
      }
    }
  }

  return { placements, pageCount: page + 1 };
}
