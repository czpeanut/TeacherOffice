/**
 * Shared Word-style page renderer used by BOTH the live editor and the print preview.
 *
 * The preview renders chapters with a read-only TipTap editor through exactly the same extensions,
 * page geometry, stylesheet and pagination engine as the live editor, so every block lands on the
 * same page / column / offset in both. Editor-only chrome stays in the layout and is only made
 * invisible in print mode (visibility: hidden), so hiding it never changes any height.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { PageSetup, PaperSize } from '@lectern/model';
import { EXAM_COLUMN_GAP_PX, layoutBlocks, type LayoutBlockInput } from '@lectern/print';

export const PAGE_GAP_PX = 20;

export type MarginPresetKey = PageSetup['margin'];

export const MARGIN_PRESETS: Record<MarginPresetKey, { label: string; desc: string; cm: number; px: number }> = {
  normal: { label: '標準', desc: '上下左右 2.54 cm', cm: 2.54, px: 56 },
  narrow: { label: '窄邊界', desc: '上下左右 1.27 cm', cm: 1.27, px: 28 },
  moderate: { label: '適中', desc: '上下左右 1.90 cm', cm: 1.9, px: 42 },
  wide: { label: '寬邊界', desc: '上下左右 3.18 cm', cm: 3.18, px: 72 },
};

/** Portrait dimensions at 96 dpi. B4 is JIS B4 (257×364 mm), the size used for Taiwanese exams. */
export const PAPER_DIMENSIONS: Record<PaperSize, { w: number; h: number; mmW: number; mmH: number; label: string }> = {
  A4: { w: 794, h: 1123, mmW: 210, mmH: 297, label: 'A4 (21×29.7cm)' },
  B4: { w: 971, h: 1376, mmW: 257, mmH: 364, label: 'B4 (25.7×36.4cm)' },
  A5: { w: 559, h: 794, mmW: 148, mmH: 210, label: 'A5 (14.8×21cm)' },
};

export interface PageGeometry {
  paperW: number;
  paperH: number;
  /** Paper size in mm for @page. */
  mmW: number;
  mmH: number;
  marginPx: number;
  usableH: number;
  contentW: number;
  colW: number;
  twoColumns: boolean;
}

export function computePageGeometry(setup: Pick<PageSetup, 'paperSize' | 'orientation' | 'margin'>, twoColumns: boolean): PageGeometry {
  const dims = PAPER_DIMENSIONS[setup.paperSize] ?? PAPER_DIMENSIONS.A4;
  const portrait = setup.orientation !== 'landscape';
  const paperW = portrait ? dims.w : dims.h;
  const paperH = portrait ? dims.h : dims.w;
  const marginPx = (MARGIN_PRESETS[setup.margin] ?? MARGIN_PRESETS.normal).px;
  const contentW = paperW - marginPx * 2;
  return {
    paperW,
    paperH,
    mmW: portrait ? dims.mmW : dims.mmH,
    mmH: portrait ? dims.mmH : dims.mmW,
    marginPx,
    usableH: paperH - marginPx * 2,
    contentW,
    colW: twoColumns ? Math.floor((contentW - EXAM_COLUMN_GAP_PX) / 2) : contentW,
    twoColumns,
  };
}

/** Classes of the EditorContent wrapper; identical in edit and print mode so text metrics match. */
export const EDITOR_CONTENT_CLASS =
  'prose prose-slate max-w-none focus:outline-none [&_.ProseMirror]:outline-none [&_.ProseMirror_table]:border-collapse [&_.ProseMirror_table]:w-full [&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-slate-400 [&_.ProseMirror_td]:p-2 [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-slate-400 [&_.ProseMirror_th]:bg-slate-100 [&_.ProseMirror_th]:p-2 [&_.ProseMirror_img]:max-w-full';

/**
 * Paged tables use the separated border model: with border-collapse, browsers paint cell borders
 * from the table grid, so rows translated onto the next column/page would leave their borders behind.
 */
export const PAGED_TABLE_CSS = `
.lp-paged .ProseMirror table { border-collapse: separate !important; border-spacing: 0 !important; }
.lp-paged .ProseMirror td,
.lp-paged .ProseMirror th { border-style: solid !important; border-width: 0 1px 1px 0 !important; }
.lp-paged .ProseMirror tr > :first-child { border-left-width: 1px !important; }
.lp-paged .ProseMirror tr:first-child > * { border-top-width: 1px !important; }
`;

let pagedTableCssInstalled = false;
function ensurePagedTableCss() {
  if (pagedTableCssInstalled || typeof document === 'undefined') return;
  const el = document.createElement('style');
  el.dataset.lecternPagedTable = '1';
  el.textContent = PAGED_TABLE_CSS;
  document.head.appendChild(el);
  pagedTableCssInstalled = true;
}

/** Print-mode rules: editor chrome keeps its box (so layout is unchanged) but is not painted. */
export const PRINT_MODE_CSS = `
.lp-print-mode .lectern-gap-helper,
.lp-print-mode .lectern-gap-helper *,
.lp-print-mode button:not([data-lp-content]),
.lp-print-mode select,
.lp-print-mode input[type="checkbox"],
.lp-print-mode input[type="radio"],
.lp-print-mode [data-lp-chrome],
.lp-print-mode [data-lp-chrome] *,
.lp-print-mode .print\\:hidden,
.lp-print-mode .print\\:hidden * { visibility: hidden !important; }
.lp-print-mode input,
.lp-print-mode textarea { border-color: transparent !important; background: transparent !important; box-shadow: none !important; }
.lp-print-mode input::placeholder,
.lp-print-mode textarea::placeholder { color: transparent !important; }
.lp-print-mode .ProseMirror p.is-editor-empty:first-child::before,
.lp-print-mode .ProseMirror .is-empty::before { content: none !important; }
.lp-print-mode .ProseMirror-selectednode,
.lp-print-mode .ProseMirror *:focus { outline: none !important; box-shadow: none !important; }
`;

let printModeCssInstalled = false;
function ensurePrintModeCss() {
  if (printModeCssInstalled || typeof document === 'undefined') return;
  const el = document.createElement('style');
  el.dataset.lecternPrintMode = '1';
  el.textContent = PRINT_MODE_CSS;
  document.head.appendChild(el);
  printModeCssInstalled = true;
}

interface Shift {
  dx: number;
  dy: number;
}

/**
 * Pagination engine. ProseMirror flows naturally at column width; every top-level block (and every
 * fragment of a split table) is translated onto the page/column slot computed by layoutBlocks.
 * All placement goes through a scoped stylesheet — never inline styles on ProseMirror-managed nodes,
 * which ProseMirror's DOMObserver would revert.
 */
export function usePagedLayout(
  containerRef: RefObject<HTMLDivElement>,
  geometry: PageGeometry,
  scale: number,
  deps: unknown[],
  onPageCount?: (count: number) => void,
): number {
  const [pageCount, setPageCount] = useState(1);
  const onPageCountRef = useRef(onPageCount);
  onPageCountRef.current = onPageCount;

  const { paperH, marginPx, usableH, contentW, colW, twoColumns } = geometry;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const pageH = paperH;
    const gapPx = PAGE_GAP_PX;

    let rafId = 0;
    let running = false;
    let lastScrollH = -1;

    const layoutScope = `lp${Math.random().toString(36).slice(2, 9)}`;
    container.dataset.layoutScope = layoutScope;
    const styleEl = document.createElement('style');
    styleEl.dataset.lecternColumns = layoutScope;
    document.head.appendChild(styleEl);
    const overlay = document.createElement('div');
    overlay.className = 'lp-layout-overlay pointer-events-none absolute inset-0';
    overlay.setAttribute('aria-hidden', 'true');
    container.appendChild(overlay);
    const childSelector = (index: number) =>
      `[data-layout-scope="${layoutScope}"] .ProseMirror > :nth-child(${index + 1})`;

    const isSpan = (el: HTMLElement) =>
      twoColumns && (el.classList.contains('node-examHeader') || el.classList.contains('node-titleBar'));
    const isBreak = (el: HTMLElement) =>
      el.classList.contains('node-pageBreak') ||
      el.dataset.type === 'pageBreak' ||
      el.classList.contains('lectern-page-break') ||
      Boolean(el.querySelector('[data-page-break]'));
    // 章節標題列一律從新的一頁頁首開始
    const isPageStart = (el: HTMLElement) =>
      el.classList.contains('node-titleBar') || el.dataset.type === 'titleBar';
    const isHeadingLike = (el: HTMLElement) =>
      /^H[1-3]$/.test(el.tagName) ||
      el.classList.contains('node-subtitleBar') ||
      el.dataset.type === 'subtitleBar' ||
      Boolean(el.querySelector('[data-node-type="subtitleBar"]'));

    const run = () => {
      const pmEl = container.querySelector('.ProseMirror') as HTMLElement | null;
      // Hidden (e.g. display:none while printing): nothing to measure, keep the last layout.
      if (!pmEl || container.getClientRects().length === 0) return;
      running = true;
      // Measure at scale 1: the zoom transform is lifted for the synchronous measurement so the
      // editor (any zoom) and the preview (any zoom) compute byte-identical positions.
      const stackEl = container.closest('[data-lp-stack]') as HTMLElement | null;
      const savedTransform = stackEl ? stackEl.style.transform : '';
      if (stackEl && savedTransform) stackEl.style.transform = 'none';
      try {
        styleEl.textContent = '';
        overlay.replaceChildren();
        const host = pmEl.parentElement;
        if (host) host.style.marginBottom = '';
        const children = Array.from(pmEl.children) as HTMLElement[];
        if (children.length === 0) {
          setPageCount(1);
          onPageCountRef.current?.(1);
          return;
        }

        const spanRules = children
          .map((child, idx) => (isSpan(child) ? `${childSelector(idx)} { width: ${contentW}px; max-width: none; }` : ''))
          .filter(Boolean);
        styleEl.textContent = spanRules.join('\n');

        const liveScale = stackEl ? 1 : scale > 0 ? scale : 1;
        const cRect = container.getBoundingClientRect();
        const topOf = (el: Element) => (el.getBoundingClientRect().top - cRect.top) / liveScale;

        const blocks = children
          .map((el, index) => ({ el, index }))
          .filter(({ el }) => !el.classList.contains('lectern-gap-helper'))
          .map(({ el, index }) => {
            const r = el.getBoundingClientRect();
            return { el, index, top: (r.top - cRect.top) / liveScale, height: r.height / liveScale };
          });

        const tableRows = blocks.map(({ el }) => {
          const table = el.matches('table') ? el : el.querySelector(':scope > table, :scope table');
          if (!table) return null;
          const rows = Array.from(table.querySelectorAll(':scope > tbody > tr, :scope > thead > tr, :scope > tr')) as HTMLElement[];
          if (rows.length < 2) return null;
          const tops = rows.map((row) => topOf(row));
          const tableBottom = (table.getBoundingClientRect().bottom - cRect.top) / liveScale;
          const heights = rows.map((_, i) => (i + 1 < rows.length ? tops[i + 1] - tops[i] : tableBottom - tops[i]));
          const headerIsTh = Array.from(rows[0].children).every((c) => c.tagName === 'TH');
          return { table: table as HTMLElement, rows, tops, heights, head: headerIsTh ? heights[0] : 0 };
        });

        const inputs: LayoutBlockInput[] = blocks.map((b, i) => {
          const stride = i + 1 < blocks.length ? Math.max(b.height, blocks[i + 1].top - b.top) : b.height;
          const tr = tableRows[i];
          return {
            h: isBreak(b.el) ? 0 : stride,
            span: isSpan(b.el),
            pageBreak: isBreak(b.el),
            keepWithNext: isHeadingLike(b.el),
            pageStart: isPageStart(b.el),
            rows: tr ? tr.heights.map((h, k) => (k === tr.heights.length - 1 ? h + (stride - b.height) : h)) : undefined,
            head: tr ? tr.head : undefined,
          };
        });
        const result = layoutBlocks(inputs, { bodyH: usableH, columns: twoColumns ? 2 : 1 });

        const slotX = (col: number) => col * (colW + EXAM_COLUMN_GAP_PX);
        const slotTop = (page: number, y: number) => page * (pageH + gapPx) + marginPx + y;

        const shiftOf = new Map<number, Shift>();
        const rules: string[] = [...spanRules];
        let visualBottom = 0;
        let next: Shift | null = null;
        for (let i = blocks.length - 1; i >= 0; i -= 1) {
          const pl = result.placements[i];
          const b = blocks[i];
          if (!pl) {
            if (next) shiftOf.set(b.index, next);
            continue;
          }
          const shift = { dx: slotX(pl.col), dy: slotTop(pl.page, pl.y) - b.top };
          shiftOf.set(b.index, shift);
          next = shift;
          visualBottom = Math.max(visualBottom, slotTop(pl.page, pl.y) + b.height);

          const tr = tableRows[i];
          if (pl.fragments && tr) {
            for (let f = 1; f < pl.fragments.length; f += 1) {
              const frag = pl.fragments[f];
              const headH = frag.repeatHead ? tr.head : 0;
              const fragTop = slotTop(frag.page, frag.y);
              // Absolute shift wanted for these rows, minus the block's own translation.
              const rowDx = slotX(frag.col) - shift.dx;
              const rowDy = fragTop + headH - tr.tops[frag.rowStart] - shift.dy;
              rules.push(
                `${childSelector(b.index)} tr:nth-child(n+${frag.rowStart + 1}):nth-child(-n+${frag.rowEnd}) { transform: translate(${Math.round(rowDx)}px, ${Math.round(rowDy)}px); }`,
              );
              const lastRow = frag.rowEnd - 1;
              visualBottom = Math.max(visualBottom, fragTop + headH + tr.tops[lastRow] + tr.heights[lastRow] - tr.tops[frag.rowStart]);
              if (frag.repeatHead) {
                // Repeated header: a static copy drawn in the overlay layer (outside ProseMirror).
                const tableRect = tr.table.getBoundingClientRect();
                const clone = tr.table.cloneNode(false) as HTMLElement;
                const colgroup = tr.table.querySelector(':scope > colgroup');
                if (colgroup) clone.appendChild(colgroup.cloneNode(true));
                const tbody = document.createElement('tbody');
                tbody.appendChild(tr.rows[0].cloneNode(true));
                clone.appendChild(tbody);
                clone.style.width = `${tableRect.width / liveScale}px`;
                clone.style.margin = '0';
                const holder = document.createElement('div');
                holder.className = `${host?.className ?? ''} lp-repeat-head`;
                holder.style.position = 'absolute';
                holder.style.left = `${(tableRect.left - cRect.left) / liveScale + slotX(frag.col)}px`;
                holder.style.top = `${fragTop}px`;
                holder.style.width = `${tableRect.width / liveScale}px`;
                holder.style.margin = '0';
                const pm = document.createElement('div');
                pm.className = 'ProseMirror';
                pm.appendChild(clone);
                holder.appendChild(pm);
                overlay.appendChild(holder);
              }
            }
          }
        }

        for (let i = children.length - 1; i >= 0; i -= 1) {
          const own = shiftOf.get(i);
          if (own) next = own;
          const shift = own ?? next;
          if (!shift) continue;
          if (Math.abs(shift.dx) > 0.5 || Math.abs(shift.dy) > 0.5) {
            rules.unshift(`${childSelector(i)} { transform: translate(${Math.round(shift.dx)}px, ${Math.round(shift.dy)}px); }`);
          }
        }
        styleEl.textContent = rules.join('\n');

        if (host) {
          const naturalBottom = (host.getBoundingClientRect().bottom - cRect.top) / liveScale;
          host.style.marginBottom = `${Math.round(visualBottom - naturalBottom)}px`;
        }
        const total = Math.max(1, result.pageCount);
        setPageCount(total);
        onPageCountRef.current?.(total);
        lastScrollH = container.scrollHeight;
      } finally {
        running = false;
        if (stackEl && savedTransform) stackEl.style.transform = savedTransform;
      }
    };

    const schedule = () => {
      if (running) return;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(run);
    };

    schedule();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        lastScrollH = -1;
        schedule();
      });
    }
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (running) return;
            if (Math.abs(container.scrollHeight - lastScrollH) <= 2) return;
            schedule();
          })
        : null;
    ro?.observe(container);
    const pmEl = container.querySelector('.ProseMirror');
    if (pmEl) ro?.observe(pmEl);
    // Rules target blocks by :nth-child, so re-run whenever top-level children are added or removed.
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(() => schedule()) : null;
    if (pmEl && mo) mo.observe(pmEl, { childList: true });
    // Content changes inside blocks (typing, NodeView re-renders, images, KaTeX) change heights.
    const moDeep = typeof MutationObserver !== 'undefined' ? new MutationObserver(() => schedule()) : null;
    if (pmEl && moDeep) moDeep.observe(pmEl, { subtree: true, characterData: true, childList: true });
    const onLoad = (e: Event) => {
      if ((e.target as HTMLElement)?.tagName === 'IMG') schedule();
    };
    container.addEventListener('load', onLoad, true);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      mo?.disconnect();
      moDeep?.disconnect();
      container.removeEventListener('load', onLoad, true);
      styleEl.remove();
      overlay.remove();
      const host = container.querySelector('.ProseMirror')?.parentElement;
      if (host) host.style.marginBottom = '';
      delete container.dataset.layoutScope;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paperH, marginPx, usableH, contentW, colW, twoColumns, scale, ...deps]);

  return pageCount;
}

export interface PageStackProps {
  geometry: PageGeometry;
  pageCount: number;
  scale: number;
  paperClass: string;
  contentRef: RefObject<HTMLDivElement>;
  children: ReactNode;
  /** Rendered after the document content (edit mode extras); excluded from pagination. */
  afterContent?: ReactNode;
  printMode?: boolean;
  headerText?: string;
  footerLeft?: string;
  pageNumberOffset?: number;
  totalPages?: number;
}

/** Page cards (background), header/footer in the margins and the continuous content layer. */
export function PageStack({
  geometry,
  pageCount,
  scale,
  paperClass,
  contentRef,
  children,
  afterContent,
  printMode = false,
  headerText = '',
  footerLeft = '',
  pageNumberOffset = 0,
  totalPages,
}: PageStackProps) {
  useEffect(() => {
    ensurePagedTableCss();
    if (printMode) ensurePrintModeCss();
  }, [printMode]);
  const { paperW, paperH, marginPx, colW, twoColumns } = geometry;
  const stackH = pageCount * paperH + (pageCount - 1) * PAGE_GAP_PX;
  const total = totalPages ?? pageNumberOffset + pageCount;
  const marginTextStyle = { fontFamily: '"Microsoft JhengHei", "Noto Sans TC", sans-serif' };

  return (
    <div
      className={`lp-paged relative shrink-0 ${printMode ? 'lp-print-mode' : ''}`}
      style={{ width: `${Math.round(paperW * scale)}px`, minHeight: `${Math.round(stackH * scale)}px` }}
    >
      <div
        className="relative origin-top-left"
        data-lp-stack=""
        data-page-count={pageCount}
        data-paper-h={paperH}
        style={{ width: `${paperW}px`, minHeight: `${stackH}px`, transform: scale !== 1 ? `scale(${scale})` : undefined }}
      >
        <div className="pointer-events-none absolute inset-0 z-0">
          {Array.from({ length: pageCount }).map((_, idx) => {
            const pageTop = idx * (paperH + PAGE_GAP_PX);
            return (
              <div key={idx}>
                <div
                  className={`lp-page absolute left-0 right-0 ${printMode ? '' : 'border border-slate-400 shadow-[0_2px_8px_rgba(15,23,42,0.08)]'} ${paperClass}`}
                  data-page-index={idx + 1}
                  style={{ top: `${pageTop}px`, height: `${paperH}px` }}
                >
                  {twoColumns && (
                    <div
                      className="absolute border-l border-slate-400"
                      style={{ left: `${marginPx + colW + EXAM_COLUMN_GAP_PX / 2}px`, top: `${marginPx}px`, bottom: `${marginPx}px` }}
                    />
                  )}
                  {headerText && (
                    <div
                      className="absolute text-right text-[10px] text-slate-500"
                      style={{ ...marginTextStyle, left: `${marginPx}px`, right: `${marginPx}px`, top: `${Math.max(4, marginPx / 2 - 7)}px` }}
                    >
                      {headerText}
                    </div>
                  )}
                  <div
                    className="absolute flex justify-between text-[10px] text-slate-600"
                    style={{ ...marginTextStyle, left: `${marginPx}px`, right: `${marginPx}px`, bottom: `${Math.max(4, marginPx / 2 - 7)}px` }}
                  >
                    <span>{footerLeft}</span>
                    <span>
                      第 {pageNumberOffset + idx + 1} 頁 / 共 {total} 頁
                    </span>
                  </div>
                  {!printMode && (
                    <div className="absolute right-2 top-2 z-20 border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 shadow-xs">
                      第 {idx + 1} / {pageCount} 頁
                    </div>
                  )}
                </div>
                {!printMode && idx < pageCount - 1 && (
                  <div
                    className="absolute left-0 right-0 z-20 flex items-center justify-center border-y border-slate-300 bg-slate-200/95"
                    style={{ top: `${pageTop + paperH}px`, height: `${PAGE_GAP_PX}px` }}
                  >
                    <span className="border border-slate-300 bg-white px-2.5 py-0 text-[10px] font-semibold text-slate-600">
                      第 {idx + 1} 頁結束 · 第 {idx + 2} 頁開始
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div ref={contentRef} className="relative z-10" style={{ padding: `${marginPx}px` }}>
          <div style={{ width: `${colW}px` }}>{children}</div>
          {afterContent}
        </div>
      </div>
    </div>
  );
}

/**
 * Prints the page stacks found under `scope` exactly as laid out on screen: every page becomes one
 * physical sheet of `mmW`×`mmH` mm, cut from a clone of the stack at its page offset.
 */
export function printPagedStacks(scope: ParentNode, geometry: Pick<PageGeometry, 'mmW' | 'mmH' | 'paperW' | 'paperH'>): () => void {
  const root = document.createElement('div');
  root.id = 'lp-print-root';
  root.className = 'lp-paged lp-print-mode';
  ensurePrintModeCss();
  ensurePagedTableCss();
  let layoutCss = '';
  scope.querySelectorAll<HTMLElement>('[data-lp-stack]').forEach((stack, stackIndex) => {
    const count = Number(stack.dataset.pageCount ?? '1');
    // Freeze the current layout under a print-only scope so a re-layout of the (hidden) live view
    // cannot alter the sheets.
    const liveScope = stack.querySelector<HTMLElement>('[data-layout-scope]')?.dataset.layoutScope;
    const printScope = `lpprint${stackIndex}`;
    if (liveScope) {
      const sheetCss = document.querySelector(`style[data-lectern-columns="${liveScope}"]`)?.textContent ?? '';
      layoutCss += sheetCss.split(`data-layout-scope="${liveScope}"`).join(`data-layout-scope="${printScope}"`) + '\n';
    }
    for (let i = 0; i < count; i += 1) {
      const sheet = document.createElement('div');
      sheet.className = 'lp-sheet';
      const clone = stack.cloneNode(true) as HTMLElement;
      clone.removeAttribute('data-lp-stack');
      if (liveScope) clone.querySelector<HTMLElement>('[data-layout-scope]')?.setAttribute('data-layout-scope', printScope);
      // Tailwind print:hidden would collapse chrome at print time and shift the layout; keep its box.
      clone.querySelectorAll('.print\\:hidden').forEach((el) => {
        el.classList.remove('print:hidden');
        el.setAttribute('data-lp-chrome', '');
      });
      clone.style.position = 'absolute';
      clone.style.left = '0';
      clone.style.top = '0';
      // A transform (not top) plus contain:strict on the sheet keeps the clone monolithic: the print
      // engine must not fragment it and push rows that straddle a sheet boundary.
      clone.style.transform = `translateY(${-i * (geometry.paperH + PAGE_GAP_PX)}px)`;
      sheet.appendChild(clone);
      root.appendChild(sheet);
    }
  });
  const style = document.createElement('style');
  style.textContent = `${layoutCss}
@media screen { #lp-print-root { display: none !important; } }
@media print {
  @page { size: ${geometry.mmW}mm ${geometry.mmH}mm; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: auto !important; overflow: visible !important; }
  body > *:not(#lp-print-root) { display: none !important; }
  #lp-print-root { display: block !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  #lp-print-root .lp-sheet { position: relative; overflow: hidden; contain: strict; width: ${geometry.mmW}mm; height: ${geometry.mmH}mm; break-after: page; page-break-after: always; background: #fff; }
  #lp-print-root .lp-sheet:last-child { break-after: auto; page-break-after: auto; }
}`;
  document.head.appendChild(style);
  document.body.appendChild(root);
  return () => {
    root.remove();
    style.remove();
  };
}
