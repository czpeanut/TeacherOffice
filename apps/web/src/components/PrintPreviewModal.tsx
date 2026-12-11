import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Columns2, FileText, Printer, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ChapterDoc, ChoiceStyle, DocumentStyleTheme, LayoutPreset, PageSetup } from '@lectern/model';
import { isExamLayout } from '@lectern/model';
import { PAGE_GAP_PX, PagedChapterView, computePageGeometry, printPagedStacks } from '@lectern/editor';
import { EXAM_COLUMN_GAP_PX as COLUMN_GAP_PX, layoutBlocks, type PrintEdition } from '@lectern/print';
import { Button } from '@lectern/ui';

interface PrintPreviewModalProps {
  open: boolean;
  html: string;
  edition: PrintEdition;
  layout?: LayoutPreset;
  projectName?: string;
  onChangeEdition: (ed: PrintEdition) => void;
  onClose: () => void;
  /** Student/teacher editions render these chapters with the editor's own paged renderer. */
  chapters?: ChapterDoc[];
  pageSetup?: PageSetup;
  twoColumns?: boolean;
  styleTheme?: DocumentStyleTheme;
  choiceStyle?: ChoiceStyle;
  footerLeft?: string;
}

const PAPER_SPECS: Record<
  string,
  { label: string; widthMm: number; heightMm: number; widthPx: number; heightPx: number }
> = {
  handout: { label: 'A4 直向 (210×297mm)', widthMm: 210, heightMm: 297, widthPx: 794, heightPx: 1123 },
  'exam-a4': { label: 'A4 雙欄考卷 (210×297mm)', widthMm: 210, heightMm: 297, widthPx: 794, heightPx: 1123 },
  'exam-b4': { label: 'B4 橫向雙欄 (364×257mm)', widthMm: 364, heightMm: 257, widthPx: 1376, heightPx: 971 },
  'exam-single': { label: 'A4 單欄考卷 (210×297mm)', widthMm: 210, heightMm: 297, widthPx: 794, heightPx: 1123 },
  booklet: { label: 'A5 手冊 (148×210mm)', widthMm: 148, heightMm: 210, widthPx: 559, heightPx: 794 },
};

function buildWordPaginatedSrcDoc(
  rawHtml: string,
  baseUri: string,
  paper: { widthMm: number; heightMm: number; widthPx: number; heightPx: number },
  zoom: number,
  twoUp: boolean,
  projectName: string,
  twoColumns: boolean,
): string {
  const previewCss = `
    <style id="lectern-word-preview-style">
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #cbd5e1 !important;
        min-height: 100%;
      }
      #preview-stage {
        display: flex;
        flex-wrap: ${twoUp ? 'wrap' : 'nowrap'};
        flex-direction: ${twoUp ? 'row' : 'column'};
        justify-content: center;
        align-items: ${twoUp ? 'flex-start' : 'center'};
        gap: 24px;
        padding: 24px 20px 40px 20px;
      }
      .preview-page-slot {
        position: relative;
        flex-shrink: 0;
      }
      .preview-page {
        width: ${paper.widthPx}px;
        height: ${paper.heightPx}px;
        background: #ffffff;
        border: 1px solid #94a3b8;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18);
        padding: 53px 53px 44px 53px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        overflow: hidden;
        transform-origin: top left;
        box-sizing: border-box;
      }
      .preview-page-body {
        flex: 1 1 auto;
        overflow: hidden;
      }
      .preview-page-footer {
        flex-shrink: 0;
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-top: 0.75pt solid #cbd5e1;
        padding-top: 6px;
        margin-top: 8px;
        font-size: 8.5pt;
        color: #475569;
        font-family: "Microsoft JhengHei", "Noto Sans TC", sans-serif;
      }
      .preview-measure-root {
        position: absolute;
        left: -99999px;
        top: 0;
        width: ${paper.widthPx - 106}px;
        visibility: hidden;
      }
      /* Columns are laid out explicitly per page (left → right → next page), never by CSS multi-column. */
      .preview-measure-root.lectern-doc,
      .preview-page .lectern-doc {
        column-count: auto !important;
        column-rule: none !important;
      }
      .lp-band-cols {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        column-gap: ${COLUMN_GAP_PX}px;
        align-items: start;
        background: linear-gradient(#334155, #334155) center / 1px 100% no-repeat;
      }
      .lp-continued { border-top-style: dashed !important; }
      @media print {
        @page { size: ${paper.widthMm}mm ${paper.heightMm}mm; margin: 0; }
        html, body { background: #ffffff !important; }
        #preview-stage { display: block !important; padding: 0 !important; gap: 0 !important; }
        .preview-page-slot {
          width: auto !important;
          height: auto !important;
          break-after: page;
          page-break-after: always;
        }
        .preview-page-slot:last-child { break-after: auto; page-break-after: auto; }
        .preview-page {
          transform: none !important;
          border: none !important;
          box-shadow: none !important;
          width: ${paper.widthMm}mm !important;
          height: ${paper.heightMm}mm !important;
        }
      }
    </style>
  `;

  const paginationScript = `
    <script>
      (function () {
        var ZOOM = ${zoom};
        var PAGE_W = ${paper.widthPx};
        var PAGE_H = ${paper.heightPx};
        var MAX_BODY_H = ${paper.heightPx - 53 - 44 - 32};
        var PROJECT_NAME = ${JSON.stringify(projectName)};
        var TWO_COL = ${twoColumns ? 'true' : 'false'};
        var BODY_W = ${paper.widthPx - 106};
        var COL_W = ${Math.floor((paper.widthPx - 106 - COLUMN_GAP_PX) / 2)};

        function applyZoom(z) {
          ZOOM = z;
          var slots = document.querySelectorAll('.preview-page-slot');
          for (var i = 0; i < slots.length; i++) {
            var slot = slots[i];
            var page = slot.querySelector('.preview-page');
            if (!page) continue;
            slot.style.width = Math.round(PAGE_W * ZOOM) + 'px';
            slot.style.height = Math.round(PAGE_H * ZOOM) + 'px';
            page.style.transform = 'scale(' + ZOOM + ')';
          }
        }

        function isHeadingLike(el) {
          if (!el || !el.classList) return false;
          if (el.classList.contains('title-bar') || el.classList.contains('subtitle-bar')) return true;
          var tag = el.tagName;
          return tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4';
        }

        function isPageBreak(el) {
          return el && el.classList && el.classList.contains('page-break');
        }

        function measureOuterHeight(el) {
          var rect = el.getBoundingClientRect();
          var style = window.getComputedStyle(el);
          var mt = parseFloat(style.marginTop) || 0;
          var mb = parseFloat(style.marginBottom) || 0;
          return rect.height + mt + mb;
        }

        var layoutBlocks = (${layoutBlocks.toString()});

        function isSpanBlock(el) {
          if (!TWO_COL || !el || el.nodeType !== 1) return false;
          var span = window.getComputedStyle(el).columnSpan;
          return span === 'all';
        }

        function makeMeasureRoot(width) {
          var root = document.createElement('div');
          root.className = 'preview-measure-root lectern-doc';
          root.style.width = width + 'px';
          document.body.appendChild(root);
          return root;
        }

        // Split a too-tall table by rows (repeating <thead>) or a too-tall container by its child blocks.
        function splitTall(el, root, maxH) {
          var out = [];
          if (el.tagName === 'TABLE') {
            var thead = el.querySelector(':scope > thead');
            var rows = Array.prototype.slice.call(el.querySelectorAll(':scope > tbody > tr, :scope > tr'));
            if (rows.length < 2) return null;
            var tbody = null;
            var clone = null;
            var startChunk = function () {
              clone = el.cloneNode(false);
              if (out.length > 0) clone.classList.add('lp-continued');
              if (thead) clone.appendChild(thead.cloneNode(true));
              tbody = document.createElement('tbody');
              clone.appendChild(tbody);
              root.appendChild(clone);
            };
            startChunk();
            for (var r = 0; r < rows.length; r++) {
              tbody.appendChild(rows[r]);
              if (tbody.children.length > 1 && measureOuterHeight(clone) > maxH) {
                tbody.removeChild(rows[r]);
                out.push({ el: clone, height: measureOuterHeight(clone) });
                startChunk();
                tbody.appendChild(rows[r]);
              }
            }
            out.push({ el: clone, height: measureOuterHeight(clone) });
            el.remove();
            return out;
          }
          var kids = Array.prototype.slice.call(el.children);
          if (el.tagName !== 'DIV' || kids.length < 2) return null;
          var box = null;
          var startBox = function () {
            box = el.cloneNode(false);
            if (out.length > 0) box.classList.add('lp-continued');
            root.appendChild(box);
          };
          startBox();
          for (var k = 0; k < kids.length; k++) {
            box.appendChild(kids[k]);
            if (box.children.length > 1 && measureOuterHeight(box) > maxH) {
              box.removeChild(kids[k]);
              out.push({ el: box, height: measureOuterHeight(box) });
              startBox();
              box.appendChild(kids[k]);
            }
          }
          out.push({ el: box, height: measureOuterHeight(box) });
          el.remove();
          return out;
        }

        function paginate() {
          var docEl = document.querySelector('.lectern-doc');
          if (!docEl) return;
          var fullRoot = makeMeasureRoot(BODY_W);
          var colRoot = TWO_COL ? makeMeasureRoot(COL_W) : fullRoot;

          var rawChildren = Array.prototype.slice.call(docEl.children);
          var expandedBlocks = [];

          for (var i = 0; i < rawChildren.length; i++) {
            var child = rawChildren[i];
            var span = isSpanBlock(child);
            var root = span || !TWO_COL ? fullRoot : colRoot;
            root.appendChild(child);
            var h = measureOuterHeight(child);
            if (h > MAX_BODY_H && !isPageBreak(child)) {
              var parts = splitTall(child, root, MAX_BODY_H);
              if (parts) {
                for (var q = 0; q < parts.length; q++) {
                  expandedBlocks.push({ el: parts[q].el, height: parts[q].height, span: span });
                }
                continue;
              }
            }
            expandedBlocks.push({ el: child, height: h, span: span });
          }

          var result = layoutBlocks(
            expandedBlocks.map(function (b) {
              return {
                h: b.height,
                span: b.span,
                pageBreak: isPageBreak(b.el),
                keepWithNext: isHeadingLike(b.el),
              };
            }),
            { bodyH: MAX_BODY_H, columns: TWO_COL ? 2 : 1 },
          );

          var pages = [];
          for (var pi = 0; pi < result.pageCount; pi++) pages.push([]);
          for (var idx = 0; idx < expandedBlocks.length; idx++) {
            var pl = result.placements[idx];
            if (!pl) continue;
            pages[pl.page].push({ el: expandedBlocks[idx].el, place: pl });
          }
          while (pages.length > 1 && pages[pages.length - 1].length === 0) pages.pop();

          fullRoot.remove();
          if (colRoot !== fullRoot) colRoot.remove();
          docEl.remove();
          var creditEl = document.querySelector('.footer-credit');
          var creditText = creditEl ? creditEl.textContent : '';
          if (creditEl) creditEl.remove();

          var stage = document.createElement('div');
          stage.id = 'preview-stage';
          var totalPages = pages.length;

          for (var p = 0; p < totalPages; p++) {
            var slot = document.createElement('div');
            slot.className = 'preview-page-slot';
            slot.setAttribute('data-page-index', String(p + 1));

            var pageEl = document.createElement('div');
            pageEl.className = 'preview-page';

            var bodyEl = document.createElement('div');
            bodyEl.className = 'preview-page-body';
            var innerDoc = document.createElement('div');
            innerDoc.className = 'lectern-doc';
            var band = null;
            pages[p].forEach(function (b) {
              if (!TWO_COL) {
                innerDoc.appendChild(b.el);
                return;
              }
              if (b.place.span) {
                innerDoc.appendChild(b.el);
                band = null;
                return;
              }
              if (!band) {
                band = document.createElement('div');
                band.className = 'lp-band-cols';
                band.appendChild(document.createElement('div'));
                band.appendChild(document.createElement('div'));
                band.children[0].className = 'lp-col';
                band.children[1].className = 'lp-col';
                innerDoc.appendChild(band);
              }
              band.children[b.place.col].appendChild(b.el);
            });
            bodyEl.appendChild(innerDoc);

            var footerEl = document.createElement('div');
            footerEl.className = 'preview-page-footer';
            var leftSpan = document.createElement('span');
            leftSpan.textContent = creditText || PROJECT_NAME || '';
            var rightSpan = document.createElement('span');
            rightSpan.textContent = '第 ' + (p + 1) + ' 頁 / 共 ' + totalPages + ' 頁';
            footerEl.appendChild(leftSpan);
            footerEl.appendChild(rightSpan);

            pageEl.appendChild(bodyEl);
            pageEl.appendChild(footerEl);
            slot.appendChild(pageEl);
            stage.appendChild(slot);
          }

          document.body.appendChild(stage);
          applyZoom(ZOOM);

          window.parent.postMessage({ type: 'lectern-preview-pages', totalPages: totalPages }, '*');

          window.addEventListener('message', function (ev) {
            if (!ev.data || typeof ev.data !== 'object') return;
            if (ev.data.type === 'lectern-preview-zoom') {
              applyZoom(ev.data.zoom);
            } else if (ev.data.type === 'lectern-preview-scroll-page') {
              var target = document.querySelector('.preview-page-slot[data-page-index="' + ev.data.page + '"]');
              if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else if (ev.data.type === 'lectern-preview-layout') {
              stage.style.flexWrap = ev.data.twoUp ? 'wrap' : 'nowrap';
              stage.style.flexDirection = ev.data.twoUp ? 'row' : 'column';
              stage.style.alignItems = ev.data.twoUp ? 'flex-start' : 'center';
            }
          });

          window.addEventListener('scroll', function () {
            var slots = document.querySelectorAll('.preview-page-slot');
            var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
            var current = 1;
            for (var i = 0; i < slots.length; i++) {
              if (slots[i].offsetTop <= scrollTop + 120) {
                current = i + 1;
              }
            }
            window.parent.postMessage({ type: 'lectern-preview-current-page', currentPage: current }, '*');
          }, { passive: true });
        }

        function start() {
          if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(function () { setTimeout(paginate, 40); });
          } else {
            setTimeout(paginate, 60);
          }
        }
        if (document.readyState === 'complete') start();
        else window.addEventListener('load', start);
      })();
    </script>
  `;

  let out = rawHtml;
  if (out.includes('<head>')) {
    out = out.replace('<head>', `<head><base href="${baseUri}">`);
  }
  if (out.includes('</head>')) {
    out = out.replace('</head>', `${previewCss}</head>`);
  } else {
    out = `${previewCss}${out}`;
  }
  if (out.includes('</body>')) {
    out = out.replace('</body>', `${paginationScript}</body>`);
  } else {
    out = `${out}${paginationScript}`;
  }
  return out;
}

export function PrintPreviewModal({
  open,
  html,
  edition,
  layout = 'handout',
  projectName = '',
  onChangeEdition,
  onClose,
  chapters,
  pageSetup,
  twoColumns = false,
  styleTheme = 'buxiban',
  choiceStyle = 'alpha',
  footerLeft = '',
}: PrintPreviewModalProps) {
  const pagedMode = edition !== 'answer-sheet' && !!chapters && !!pageSetup;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pageCounts, setPageCounts] = useState<Record<string, number>>({});
  const pagedGeometry = pageSetup ? computePageGeometry(pageSetup, twoColumns) : null;
  const pageCountHandlers = useMemo(() => {
    const map: Record<string, (n: number) => void> = {};
    for (const c of chapters ?? []) {
      map[c.id] = (n: number) => setPageCounts((prev) => (prev[c.id] === n ? prev : { ...prev, [c.id]: n }));
    }
    return map;
  }, [chapters]);
  const chapterOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = 0;
    for (const c of chapters ?? []) {
      offsets.push(acc);
      acc += pageCounts[c.id] ?? 1;
    }
    return { offsets, total: Math.max(1, acc) };
  }, [chapters, pageCounts]);

  const pagedPages = useCallback(
    () => Array.from(scrollRef.current?.querySelectorAll<HTMLElement>('.lp-page') ?? []),
    [],
  );
  const onPagedScroll = () => {
    const box = scrollRef.current;
    if (!box) return;
    const top = box.getBoundingClientRect().top + 40;
    let current = 1;
    pagedPages().forEach((el, i) => {
      if (el.getBoundingClientRect().top <= top) current = i + 1;
    });
    setCurrentPage(current);
  };
  const printPaged = () => {
    if (!scrollRef.current || !pagedGeometry) return;
    const cleanup = printPagedStacks(scrollRef.current, pagedGeometry);
    const done = () => {
      window.removeEventListener('afterprint', done);
      cleanup();
    };
    window.addEventListener('afterprint', done);
    window.print();
  };
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(0.75);
  const [twoUp, setTwoUp] = useState(false);
  const [pagesReady, setPagesReady] = useState(false);

  const paper = PAPER_SPECS[layout] ?? PAPER_SPECS.handout;
  const paperLabel = pagedGeometry && pageSetup
    ? `${pageSetup.paperSize} ${pageSetup.orientation === 'landscape' ? '橫向' : '直向'}${twoColumns ? '雙欄' : ''} (${pagedGeometry.mmW}×${pagedGeometry.mmH}mm)`
    : paper.label;

  const srcDoc = useMemo(() => {
    if (!open || !html || pagedMode) return '';
    return buildWordPaginatedSrcDoc(
      html,
      document.baseURI,
      paper,
      zoom,
      twoUp,
      projectName,
      layout === 'exam-a4' || layout === 'exam-b4',
    );
    // Intentionally omit zoom and twoUp so toggling them updates via postMessage without re-paginating
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, html, paper, projectName, layout, pagedMode]);

  useEffect(() => {
    if (!open) return;
    setCurrentPage(1);
    setTotalPages(1);
    setPagesReady(false);
    const handler = (ev: MessageEvent) => {
      if (!ev.data || typeof ev.data !== 'object') return;
      if (ev.data.type === 'lectern-preview-pages') {
        setTotalPages(Math.max(1, Number(ev.data.totalPages ?? 1)));
        setPagesReady(true);
      } else if (ev.data.type === 'lectern-preview-current-page') {
        setCurrentPage(Math.max(1, Number(ev.data.currentPage ?? 1)));
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [open, html]);

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage({ type: 'lectern-preview-zoom', zoom }, '*');
  }, [zoom]);

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage({ type: 'lectern-preview-layout', twoUp }, '*');
  }, [twoUp]);

  if (!open) return null;

  const pageTotal = pagedMode ? chapterOffsets.total : totalPages;
  const jumpToPage = (p: number) => {
    const clamped = Math.min(pageTotal, Math.max(1, p));
    setCurrentPage(clamped);
    if (pagedMode) {
      pagedPages()[clamped - 1]?.scrollIntoView({ block: 'start' });
      return;
    }
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'lectern-preview-scroll-page', page: clamped },
      '*',
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 lectern-enter">
      <div className="flex h-[92vh] w-full max-w-6xl flex-col border-2 border-slate-900 bg-white shadow-[10px_10px_0px_#0f172a]">
        {/* Top Word-style Ribbon */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-white px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-900">列印與 PDF 預覽</span>
            <span className="border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {paperLabel}
            </span>
            <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
              {(['student', 'teacher', 'answer-sheet'] as PrintEdition[]).map((ed) => (
                <button
                  key={ed}
                  type="button"
                  onClick={() => onChangeEdition(ed)}
                  className={`border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    edition === ed
                      ? 'border-indigo-700 bg-indigo-700 text-white'
                      : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {ed === 'student' ? '學生版' : ed === 'teacher' ? '教師版' : '獨立簡答表'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Single vs Two-Page Toggle */}
            <div className={`${pagedMode ? 'hidden' : 'flex'} items-center border border-slate-300 bg-slate-50`}>
              <button
                type="button"
                onClick={() => setTwoUp(false)}
                title="單頁直列預覽"
                className={`flex items-center gap-1 px-2 py-1 text-xs font-medium cursor-pointer ${
                  !twoUp ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                <FileText className="h-3.5 w-3.5" /> 單頁
              </button>
              <button
                type="button"
                onClick={() => setTwoUp(true)}
                title="雙頁並排預覽"
                className={`flex items-center gap-1 px-2 py-1 text-xs font-medium cursor-pointer ${
                  twoUp ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" /> 雙頁
              </button>
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center border border-slate-300 bg-slate-50">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))))}
                title="縮小"
                className="p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <select
                aria-label="預覽縮放比例"
                value={String(Math.round(zoom * 100))}
                onChange={(e) => setZoom(Number(e.target.value) / 100)}
                className="bg-transparent px-1.5 py-0.5 text-xs font-semibold text-slate-800 focus:outline-none"
              >
                {[50, 65, 75, 85, 100, 120].map((pct) => (
                  <option key={pct} value={String(pct)}>
                    {pct}%
                  </option>
                ))}
                {![50, 65, 75, 85, 100, 120].includes(Math.round(zoom * 100)) && (
                  <option value={String(Math.round(zoom * 100))}>
                    {Math.round(zoom * 100)}%
                  </option>
                )}
              </select>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
                title="放大"
                className="p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <Button
              size="sm"
              onClick={() => {
                // Print exactly the paginated pages shown in the preview (WYSIWYG).
                if (pagedMode) {
                  printPaged();
                  return;
                }
                const frameWin = iframeRef.current?.contentWindow;
                if (pagesReady && frameWin) {
                  frameWin.focus();
                  frameWin.print();
                  return;
                }
                const w = window.open('', '_blank');
                if (w) {
                  const htmlWithBase = html.replace(
                    '<head>',
                    `<head><base href="${document.baseURI}">`,
                  );
                  w.document.write(htmlWithBase);
                  w.document.close();
                  w.onload = () => w.print();
                }
              }}
            >
              <Printer className="h-4 w-4" /> 列印 / 另存 PDF
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉列印預覽"
              className="border border-slate-300 p-1.5 text-slate-500 hover:border-slate-900 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Word-style Page Navigation Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-100 px-4 py-1.5 text-xs">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
              className="flex items-center gap-0.5 border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> 上一頁
            </button>
            <span className="px-2 font-semibold text-slate-800">
              第 {currentPage} / {pageTotal} 頁
            </span>
            <button
              type="button"
              disabled={currentPage >= pageTotal}
              onClick={() => jumpToPage(currentPage + 1)}
              className="flex items-center gap-0.5 border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              下一頁 <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {Array.from({ length: pageTotal }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => jumpToPage(p)}
                className={`border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                  currentPage === p
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-200'
                }`}
              >
                P{p}
              </button>
            ))}
          </div>
        </div>

        {/* Paginated Word-style Desk Canvas */}
        {pagedMode && pageSetup ? (
          <div
            ref={scrollRef}
            onScroll={onPagedScroll}
            data-lp-preview=""
            className="flex-1 w-full overflow-auto bg-slate-300"
          >
            <div className="flex flex-col items-center px-5 py-6" style={{ gap: `${PAGE_GAP_PX * zoom}px` }}>
              {chapters!.map((c, i) => (
                <PagedChapterView
                  key={c.id}
                  content={c.content}
                  pageSetup={pageSetup}
                  twoColumns={twoColumns}
                  examMode={isExamLayout(layout)}
                  edition={edition === 'teacher' ? 'teacher' : 'student'}
                  choiceStyle={choiceStyle}
                  styleTheme={styleTheme}
                  footerLeft={footerLeft}
                  pageNumberOffset={chapterOffsets.offsets[i]}
                  totalPages={chapterOffsets.total}
                  scale={zoom}
                  onPageCount={pageCountHandlers[c.id]}
                />
              ))}
            </div>
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            title="Print Preview"
            srcDoc={srcDoc}
            className="flex-1 w-full bg-slate-300"
          />
        )}
      </div>
    </div>
  );
}
