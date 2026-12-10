import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Table, { TableView } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';

class PaginatedTableView extends TableView {
  override ignoreMutation(mutation: MutationRecord | { type: 'selection'; target: globalThis.Node }): boolean {
    if (
      mutation.type === 'attributes' &&
      (mutation.attributeName === 'style' || mutation.attributeName === 'data-page-push')
    ) {
      return true;
    }
    return super.ignoreMutation(mutation as never);
  }
}
import TextStyle from '@tiptap/extension-text-style';
import FontFamily from '@tiptap/extension-font-family';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Image from '@tiptap/extension-image';
import type { ChoiceStyle, DocumentStyleTheme } from '@lectern/model';
import { EXAM_COLUMN_GAP_PX, layoutBlocks } from '@lectern/print';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AArrowDown,
  AArrowUp,
  Bold,
  BookPlus,
  ChevronDown,
  ChevronUp,
  Columns2,
  Eraser,
  Eye,
  EyeOff,
  FileUp,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Minus,
  PanelLeft,
  Plus,
  Printer,
  Redo2,
  Ruler,
  Scissors,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  EditorContext,
  type EditionMode,
  type QuestionPickerOpenRequest,
} from './EditorContext.js';
import { DOCUMENT_STYLE_THEME_LIST, DOCUMENT_STYLE_THEMES, resolveStyleTheme } from './themePresets.js';
import { FontSizeExtension } from './extensions/FontSize.js';
import { IndentExtension, LineHeightExtension } from './extensions/WordParagraph.js';
import { MathBlockExtension, MathInlineExtension } from './extensions/MathNodes.js';
import {
  AnswerSpaceExtension,
  CalloutExtension,
  ChoicesExtension,
  ClozeExtension,
  ExamHeaderExtension,
  ExampleExtension,
  ExerciseExtension,
  FigureExtension,
  PageBreakExtension,
  QuestionGroupExtension,
  SolutionExtension,
  SubtitleBarExtension,
  TitleBarExtension,
  ZhuyinExtension,
} from './extensions/TeacherNodes.js';
import { BlockGapHelperExtension } from './extensions/BlockGapHelper.js';

export interface HandoutEditorProps {
  chapterId: string;
  initialContent: Record<string, unknown>;
  edition: EditionMode;
  onEditionChange: (mode: EditionMode) => void;
  choiceStyle: ChoiceStyle;
  styleTheme?: DocumentStyleTheme;
  onStyleThemeChange?: (theme: DocumentStyleTheme) => void;
  /** Two-column exam layout (controlled by the project's layout preset when provided). */
  twoColumns?: boolean;
  onTwoColumnsChange?: (twoColumns: boolean) => void;
  onChange: (docJson: Record<string, unknown>) => void;
  onSplitChapter?: (beforeContent: unknown[], afterContent: unknown[]) => void;
  onSendToBoard?: (nodeJson: Record<string, unknown>, label: string) => void;
  onSaveToBank?: (nodeJson: Record<string, unknown>) => void;
  onImportWordClick?: () => void;
  onPrintClick?: () => void;
  onEditorReady?: (editor: Editor) => void;
  onOpenQuestionPicker?: (req?: QuestionPickerOpenRequest) => void;
  questionPickerOpen?: boolean;
  leftSidebar?: ReactNode;
  rightDrawer?: ReactNode;
}

type RibbonTab = 'home' | 'insert' | 'layout' | 'view';
type MarginPreset = 'normal' | 'narrow' | 'moderate' | 'wide';
type PaperSize = 'A4' | 'B4' | 'A5';
type Orientation = 'portrait' | 'landscape';

const MARGIN_PRESETS: Record<MarginPreset, { label: string; desc: string; cm: number; px: number }> = {
  normal: { label: '標準', desc: '上下左右 2.54 cm', cm: 2.54, px: 56 },
  narrow: { label: '窄邊界', desc: '上下左右 1.27 cm', cm: 1.27, px: 28 },
  moderate: { label: '適中', desc: '上下左右 1.90 cm', cm: 1.9, px: 42 },
  wide: { label: '寬邊界', desc: '上下左右 3.18 cm', cm: 3.18, px: 72 },
};

const PAPER_DIMENSIONS_PX: Record<PaperSize, { w: number; h: number; cmW: number }> = {
  A4: { w: 794, h: 1123, cmW: 21 },
  B4: { w: 945, h: 1334, cmW: 25 },
  A5: { w: 559, h: 794, cmW: 14.8 },
};

const FONT_FAMILIES = [
  { label: '預設（考卷字型）', value: '' },
  { label: '微軟正黑體', value: '"Microsoft JhengHei", "Noto Sans TC", sans-serif' },
  { label: '華康中圓體', value: '"DFYuanMedium", "Noto Sans TC", sans-serif' },
  { label: '標楷體', value: '"DFKai-SB", "BiauKai", "Noto Serif TC", serif' },
  { label: '新細明體', value: '"PMingLiU", "MingLiU", "Noto Serif TC", serif' },
  { label: '思源黑體', value: '"Noto Sans TC", sans-serif' },
  { label: 'Times New Roman', value: '"Times New Roman", serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
];

const FONT_SIZES = ['9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '20pt', '24pt', '28pt', '36pt'];

const TEXT_COLORS = ['#111827', '#dc2626', '#2563eb', '#059669', '#d97706', '#7c3aed', '#64748b'];
const HIGHLIGHT_COLORS = [
  { label: '黃', value: '#fef08a' },
  { label: '綠', value: '#bbf7d0' },
  { label: '粉', value: '#fbcfe8' },
  { label: '藍', value: '#bae6fd' },
];

const QUICK_SYMBOLS = ['°', '±', '×', '÷', '≠', '≤', '≥', '≈', '△', '∠', '⊥', '//', '→', '∴', '∵', '√', 'π', '①', '②', '③', '④'];

interface SlashCommandItem {
  id: string;
  label: string;
  desc: string;
  run: (editor: Editor) => void;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'titleBar',
    label: '標題列',
    desc: '單元徽章＋講義主標題＋年級教師資訊列',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({
          type: 'titleBar',
          attrs: { unitLabel: '單元 1', title: '單元主標題', subtitle: '國中數學｜教師講義' },
        })
        .run(),
  },
  {
    id: 'subtitleBar',
    label: '副標列',
    desc: '段次標籤＋副標題分隔列（黑白印刷高對比）',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({
          type: 'subtitleBar',
          attrs: { tag: '壹', title: '核心觀念整理', note: '' },
        })
        .run(),
  },
  {
    id: 'conceptCallout',
    label: '觀念框',
    desc: '黑白印刷高對比觀念重點框',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({
          type: 'callout',
          attrs: { variant: 'concept', title: '核心觀念' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '在此輸入核心觀念說明…' }] }],
        })
        .run(),
  },
  {
    id: 'examHeader',
    label: '考卷標頭',
    desc: '校名、考試別、班級座號姓名欄、總分欄',
    run: (ed) => ed.chain().focus().insertContent({ type: 'examHeader' }).run(),
  },
  {
    id: 'example',
    label: '例題區',
    desc: '自動編號例題區塊（含題目與詳解）',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({
          type: 'example',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '題目敘述…' }] }],
        })
        .run(),
  },
  {
    id: 'exercise',
    label: '練習／試題',
    desc: '可設配分的隨堂練習或考題',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({
          type: 'exercise',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '題目敘述…' }] }],
        })
        .run(),
  },
  {
    id: 'questionGroup',
    label: '題組',
    desc: '閱讀測驗、克漏字、素養題組',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({
          type: 'questionGroup',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '共用題幹文章…' }] },
            {
              type: 'exercise',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '第 1 小題…' }] }],
            },
          ],
        })
        .run(),
  },
  {
    id: 'choices',
    label: '選擇題選項',
    desc: '(A)(B)(C)(D) 或 (1)(2)(3)(4)',
    run: (ed) => ed.chain().focus().insertContent({ type: 'choices' }).run(),
  },
  {
    id: 'cloze',
    label: '行內填空',
    desc: '學生版顯示底線，教師版顯示紅字答案',
    run: (ed) => ed.chain().focus().insertContent({ type: 'cloze', attrs: { answer: '答案' } }).run(),
  },
  {
    id: 'solution',
    label: '詳解（教師版）',
    desc: '學生版自動隱藏，支援簡答彙整',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({
          type: 'solution',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '詳解內容…' }] }],
        })
        .run(),
  },
  {
    id: 'answerSpace',
    label: '作答空間',
    desc: '空白行 / 公分 / 作文方格紙 / 英文四線格',
    run: (ed) => ed.chain().focus().insertContent({ type: 'answerSpace' }).run(),
  },
  {
    id: 'callout',
    label: '重點框／古文對照',
    desc: '重點整理、核心公式、注意事項、原文注釋',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({
          type: 'callout',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '重點內容…' }] }],
        })
        .run(),
  },
  {
    id: 'mathBlock',
    label: '獨立公式 / 化學式',
    desc: '置中數學式或 mhchem 化學反應式',
    run: (ed) => ed.chain().focus().insertContent({ type: 'mathBlock', attrs: { latex: '' } }).run(),
  },
  {
    id: 'zhuyin',
    label: '注音標註',
    desc: '國字上方或右側標註注音',
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertContent({ type: 'zhuyin', attrs: { base: '國', bopomofo: 'ㄍㄨㄛˊ' } })
        .run(),
  },
  {
    id: 'pageBreak',
    label: '強制換頁',
    desc: '列印時從此處換到下一頁',
    run: (ed) => ed.chain().focus().insertContent({ type: 'pageBreak' }).run(),
  },
];

function RibbonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      title={label}
      className="flex shrink-0 items-center gap-1 border-r border-slate-300 pr-2 mr-1 last:border-r-0 last:pr-0"
    >
      {children}
    </div>
  );
}

export function HandoutEditor({
  chapterId,
  initialContent,
  edition,
  onEditionChange,
  choiceStyle,
  styleTheme = 'buxiban',
  onStyleThemeChange,
  twoColumns: twoColumnsProp,
  onTwoColumnsChange,
  onChange,
  onSplitChapter,
  onSendToBoard,
  onSaveToBank,
  onImportWordClick,
  onPrintClick,
  onEditorReady,
  onOpenQuestionPicker,
  questionPickerOpen = false,
  leftSidebar,
  rightDrawer,
}: HandoutEditorProps) {
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('home');
  const [ribbonMobileOpen, setRibbonMobileOpen] = useState(false);
  const [ribbonDesktopOpen, setRibbonDesktopOpen] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [zoom, setZoom] = useState(100);
  const [deskWidth, setDeskWidth] = useState(0);
  const [paginatedCount, setPaginatedCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [marginPreset, setMarginPreset] = useState<MarginPreset>('normal');
  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [orientation, setOrientation] = useState<Orientation>('portrait');
  const [twoColumns, setTwoColumnsState] = useState(twoColumnsProp ?? false);
  useEffect(() => {
    if (twoColumnsProp !== undefined) setTwoColumnsState(twoColumnsProp);
  }, [twoColumnsProp]);
  const toggleTwoColumns = () => {
    const next = !twoColumns;
    setTwoColumnsState(next);
    onTwoColumnsChange?.(next);
  };
  const [showRuler, setShowRuler] = useState(false);
  const [pageHeaderText, setPageHeaderText] = useState('');
  const [tableGridOpen, setTableGridOpen] = useState(false);
  const [tableHover, setTableHover] = useState({ rows: 3, cols: 3 });
  const [symbolOpen, setSymbolOpen] = useState(false);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [wordCount, setWordCount] = useState(0);
  const lastChapterIdRef = useRef(chapterId);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  const paperContentRef = useRef<HTMLDivElement>(null);
  const onOpenQuestionPickerRef = useRef(onOpenQuestionPicker);
  const isPaginatingRef = useRef(false);

  useEffect(() => {
    onOpenQuestionPickerRef.current = onOpenQuestionPicker;
  }, [onOpenQuestionPicker]);

  useEffect(() => {
    const el = deskRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setDeskWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const paperDims = PAPER_DIMENSIONS_PX[paperSize];
  const paperWidthPx = orientation === 'portrait' ? paperDims.w : paperDims.h;
  const paperMinHeightPx = orientation === 'portrait' ? paperDims.h : paperDims.w;
  const marginCfg = MARGIN_PRESETS[marginPreset];
  const isCompactDesk = deskWidth > 0 && deskWidth < paperWidthPx + 24;
  const effectiveScale = isCompactDesk
    ? Math.max(0.36, (deskWidth - 20) / paperWidthPx)
    : zoom / 100;

  useEffect(() => {
    const container = paperContentRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    const pageDims = PAPER_DIMENSIONS_PX[paperSize];
    const pageH = orientation === 'portrait' ? pageDims.h : pageDims.w;
    const marginPx = MARGIN_PRESETS[marginPreset].px;
    const gapPx = 20;
    const usableH = pageH - marginPx * 2;

    let rafId = 0;
    let lastScrollH = -1;

    // Column placement is applied through a scoped stylesheet (never inline styles on ProseMirror-managed
    // nodes: ProseMirror's DOMObserver would revert them).
    const layoutScope = `lp${Math.random().toString(36).slice(2, 9)}`;
    container.dataset.layoutScope = layoutScope;
    const columnStyleEl = document.createElement('style');
    columnStyleEl.dataset.lecternColumns = layoutScope;
    document.head.appendChild(columnStyleEl);
    const childSelector = (index: number) =>
      `[data-layout-scope="${layoutScope}"] .ProseMirror > :nth-child(${index + 1})`;

    /**
     * Two-column exam layout: ProseMirror flows naturally at column width; each top-level block is then
     * translated onto its page/column slot computed by the shared layoutBlocks (same as print preview).
     * Returns the page count.
     */
    const layoutTwoColumns = (children: HTMLElement[], container: HTMLElement, host: HTMLElement | null): number => {
      const pageW = orientation === 'portrait' ? pageDims.w : pageDims.h;
      const contentW = pageW - marginPx * 2;
      const colW = Math.floor((contentW - EXAM_COLUMN_GAP_PX) / 2);
      const liveScale = effectiveScale > 0 ? effectiveScale : 1;

      const isSpan = (el: HTMLElement) =>
        el.classList.contains('node-examHeader') || el.classList.contains('node-titleBar');
      const isBreak = (el: HTMLElement) =>
        el.classList.contains('node-pageBreak') ||
        el.dataset.type === 'pageBreak' ||
        el.classList.contains('lectern-page-break') ||
        Boolean(el.querySelector('[data-page-break]'));
      const isHeadingLike = (el: HTMLElement) =>
        /^H[1-3]$/.test(el.tagName) ||
        el.classList.contains('node-subtitleBar') ||
        el.dataset.type === 'subtitleBar' ||
        Boolean(el.querySelector('[data-node-type="subtitleBar"]'));

      const spanRules = children
        .map((child, idx) => (isSpan(child) ? `${childSelector(idx)} { width: ${contentW}px; max-width: none; }` : ''))
        .filter(Boolean);
      columnStyleEl.textContent = spanRules.join('\n');

      const cRect = container.getBoundingClientRect();
      const blocks = children
        .filter((el) => !el.classList.contains('lectern-gap-helper'))
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { el, top: (r.top - cRect.top) / liveScale, height: r.height / liveScale };
        });
      // Height = stride to the next block, so collapsed margins and gap helpers are accounted for.
      const inputs = blocks.map((b, i) => ({
        h: isBreak(b.el) ? 0 : i + 1 < blocks.length ? Math.max(b.height, blocks[i + 1].top - b.top) : b.height,
        span: isSpan(b.el),
        pageBreak: isBreak(b.el),
        keepWithNext: isHeadingLike(b.el),
      }));
      const result = layoutBlocks(inputs, { bodyH: usableH, columns: 2 });

      const shiftOf = new Map<HTMLElement, { dx: number; dy: number }>();
      let visualBottom = 0;
      let pending: { dx: number; dy: number } | null = null;
      for (let i = blocks.length - 1; i >= 0; i -= 1) {
        const pl = result.placements[i];
        if (!pl) {
          if (pending) shiftOf.set(blocks[i].el, pending);
          continue;
        }
        const visualTop = pl.page * (pageH + gapPx) + marginPx + pl.y;
        const shift = { dx: pl.col * (colW + EXAM_COLUMN_GAP_PX), dy: visualTop - blocks[i].top };
        shiftOf.set(blocks[i].el, shift);
        pending = shift;
        visualBottom = Math.max(visualBottom, visualTop + blocks[i].height);
      }

      // Gap helpers / page breaks follow the block after them.
      const shiftRules: string[] = [];
      let next: { dx: number; dy: number } | null = null;
      for (let i = children.length - 1; i >= 0; i -= 1) {
        const own = shiftOf.get(children[i]);
        if (own) next = own;
        const shift = own ?? next;
        if (!shift) continue;
        if (Math.abs(shift.dx) > 0.5 || Math.abs(shift.dy) > 0.5) {
          shiftRules.push(
            `${childSelector(i)} { transform: translate(${Math.round(shift.dx)}px, ${Math.round(shift.dy)}px); }`,
          );
        }
      }
      columnStyleEl.textContent = [...spanRules, ...shiftRules].join('\n');

      // Collapse the leftover natural-flow height so the paper stack ends at the last visual block.
      if (host) {
        const naturalBottom = (host.getBoundingClientRect().bottom - cRect.top) / liveScale;
        host.style.marginBottom = `${Math.round(visualBottom - naturalBottom)}px`;
      }
      return Math.max(1, result.pageCount);
    };

    const runPagination = () => {
      const pmEl = container.querySelector('.ProseMirror') as HTMLElement | null;
      if (!pmEl) return;

      isPaginatingRef.current = true;
      try {
        const children = Array.from(pmEl.children) as HTMLElement[];

        // 1. Clear previous pagination pushes / column placements (all applied via the scoped stylesheet)
        columnStyleEl.textContent = '';
        const host = pmEl.parentElement;
        if (host) host.style.marginBottom = '';

        if (children.length === 0) {
          setPaginatedCount(1);
          lastScrollH = container.scrollHeight;
          return;
        }

        if (twoColumns) {
          const total = layoutTwoColumns(children, container, host);
          setPaginatedCount(total);
          lastScrollH = container.scrollHeight;
          return;
        }

        // 2. Measure natural unpushed positions relative to container
        const cRect = container.getBoundingClientRect();
        const liveScale = effectiveScale > 0 ? effectiveScale : 1;
        const measurements = children.map((child) => {
          const r = child.getBoundingClientRect();
          return {
            el: child,
            naturalTop: (r.top - cRect.top) / liveScale,
            height: r.height / liveScale,
            isGapHelper: child.classList.contains('lectern-gap-helper'),
            isPageBreak: Boolean(
              child.dataset.type === 'pageBreak' ||
                child.classList.contains('lectern-page-break') ||
                child.querySelector('[data-page-break]'),
            ),
            isHeadingOrSubtitle: Boolean(
              /^H[1-3]$/.test(child.tagName) ||
                child.dataset.type === 'subtitleBar' ||
                child.querySelector('[data-node-type="subtitleBar"]'),
            ),
          };
        });

        // 3. Push any block that crosses a page bottom (or starts in a page gap) onto the next page's top margin
        const pushRules = new Map<number, number>();
        const applyPushRules = () => {
          columnStyleEl.textContent = Array.from(pushRules.entries())
            .map(([idx, px]) => `${childSelector(idx)} { margin-top: ${px}px !important; }`)
            .join('\n');
        };
        let extraPush = 0;
        let pageIdx = 0;
        let forceBreakNext = false;

        for (let i = 0; i < measurements.length; i += 1) {
          const m = measurements[i];
          if (m.isGapHelper) continue;

          if (m.isPageBreak) {
            pageIdx += 1;
            forceBreakNext = true;
            continue;
          }

          const blockTop = m.naturalTop + extraPush;
          const pageContentTop = pageIdx * (pageH + gapPx) + marginPx;
          const pageContentBottom = pageIdx * (pageH + gapPx) + pageH - marginPx;

          // Check keep-with-next for headings / subtitleBars
          let keepWithNextOverflow = false;
          if (m.isHeadingOrSubtitle && !forceBreakNext) {
            const nextContent = measurements.slice(i + 1).find((n) => !n.isGapHelper);
            if (
              nextContent &&
              m.height + nextContent.height <= usableH &&
              blockTop + m.height + nextContent.height + 8 > pageContentBottom
            ) {
              keepWithNextOverflow = true;
            }
          }

          const startsBeforePageTop = blockTop < pageContentTop - 1;
          const crossesBottom = blockTop + m.height > pageContentBottom;
          const shouldPushToNextPage =
            forceBreakNext ||
            keepWithNextOverflow ||
            (crossesBottom && (m.height <= usableH || pageContentBottom - blockTop < 140));

          if (shouldPushToNextPage || startsBeforePageTop) {
            if (shouldPushToNextPage && !forceBreakNext) {
              pageIdx += 1;
            }
            forceBreakNext = false;
            const targetTop = pageIdx * (pageH + gapPx) + marginPx;
            let delta = Math.max(0, Math.round(targetTop - blockTop));
            if (delta > 0) {
              pushRules.set(i, delta);
              applyPushRules();
              // Re-read exact DOM top once per page-break push to cancel CSS margin-collapse drift
              const actualTop = (m.el.getBoundingClientRect().top - cRect.top) / liveScale;
              if (actualTop < targetTop - 1) {
                delta += Math.ceil(targetTop - actualTop);
                pushRules.set(i, delta);
                applyPushRules();
              }
              const finalTop = (m.el.getBoundingClientRect().top - cRect.top) / liveScale;
              extraPush = finalTop - m.naturalTop;
            }
          } else {
            forceBreakNext = false;
          }

          // If a mega-block is taller than usableH, advance pageIdx past its end
          const blockBottomAfter = m.naturalTop + extraPush + m.height;
          while (blockBottomAfter > pageIdx * (pageH + gapPx) + pageH - marginPx && pageIdx < 100) {
            pageIdx += 1;
          }
        }

        const finalScrollH = container.scrollHeight;
        lastScrollH = finalScrollH;
        const totalPages = Math.max(
          1,
          pageIdx + 1,
          Math.ceil((finalScrollH + gapPx) / (pageH + gapPx)),
        );
        setPaginatedCount(totalPages);
      } finally {
        isPaginatingRef.current = false;
      }
    };

    const schedule = () => {
      if (isPaginatingRef.current) return;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(runPagination);
    };

    schedule();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        lastScrollH = -1;
        schedule();
      });
    }
    const ro = new ResizeObserver(() => {
      if (isPaginatingRef.current) return;
      if (Math.abs(container.scrollHeight - lastScrollH) <= 2) return;
      schedule();
    });
    ro.observe(container);
    const pmEl = container.querySelector('.ProseMirror');
    if (pmEl) ro.observe(pmEl);
    // Layout rules target blocks by :nth-child, so re-run whenever top-level children are added/removed
    // (new blocks, gap-helper widgets). Pagination itself never touches ProseMirror's children.
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(() => schedule()) : null;
    if (pmEl && mo) mo.observe(pmEl, { childList: true });
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      mo?.disconnect();
      columnStyleEl.remove();
      delete container.dataset.layoutScope;
    };
  }, [chapterId, paperSize, orientation, marginPreset, twoColumns, edition, styleTheme, wordCount, effectiveScale]);

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: '像 Word 一樣直接輸入文字，或點擊上方功能區調整字型、邊界與題型積木…',
      }),
      TextStyle,
      FontFamily,
      FontSizeExtension,
      LineHeightExtension,
      IndentExtension,
      Color,
      Highlight.configure({ multicolor: true }),
      Underline,
      Subscript,
      Superscript,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Image.configure({ inline: false, allowBase64: true }),
      Table.configure({ resizable: true, View: PaginatedTableView }),
      TableRow,
      TableCell,
      TableHeader,
      MathInlineExtension,
      MathBlockExtension,
      ExamHeaderExtension,
      TitleBarExtension,
      SubtitleBarExtension,
      ClozeExtension,
      ZhuyinExtension,
      AnswerSpaceExtension,
      ChoicesExtension,
      SolutionExtension,
      ExampleExtension,
      ExerciseExtension,
      QuestionGroupExtension,
      CalloutExtension,
      FigureExtension,
      PageBreakExtension,
      BlockGapHelperExtension.configure({
        getOnOpenQuestionPicker: () => onOpenQuestionPickerRef.current,
      }),
    ],
    [],
  );

  const editor = useEditor({
    extensions,
    content: initialContent,
    onCreate({ editor: ed }) {
      setWordCount(ed.getText().replace(/\s+/g, '').length);
    },
    onUpdate({ editor: ed }) {
      const json = ed.getJSON() as Record<string, unknown>;
      setWordCount(ed.getText().replace(/\s+/g, '').length);
      onChange(json);

      const { $from } = ed.state.selection;
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
      const match = textBefore.match(/(?:^|\s)\/([^\s/]*)$/);
      if (match) {
        setSlashOpen(true);
        setSlashQuery(match[1] ?? '');
      } else {
        setSlashOpen(false);
        setSlashQuery('');
      }
    },
  });

  useEffect(() => {
    if (editor && onEditorReady) {
      onEditorReady(editor);
    }
  }, [editor, onEditorReady]);

  useEffect(() => {
    if (!editor) return;
    if (lastChapterIdRef.current !== chapterId) {
      lastChapterIdRef.current = chapterId;
      editor.commands.setContent(initialContent, false);
      setWordCount(editor.getText().replace(/\s+/g, '').length);
    }
  }, [chapterId, initialContent, editor]);

  const filteredSlash = useMemo(() => {
    const q = slashQuery.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (item) => item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q),
    );
  }, [slashQuery]);

  const runSlashItem = (item: SlashCommandItem) => {
    if (!editor) return;
    const { $from } = editor.state.selection;
    const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
    const match = textBefore.match(/\/([^\s/]*)$/);
    if (match) {
      const from = $from.pos - match[0].length;
      const to = $from.pos;
      editor.chain().focus().deleteRange({ from, to }).run();
    }
    item.run(editor);
    setSlashOpen(false);
    setSlashQuery('');
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        editor.chain().focus().setImage({ src: reader.result }).run();
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSplitAtCursor = () => {
    if (!editor || !onSplitChapter) return;
    const json = editor.getJSON();
    const content = Array.isArray(json.content) ? json.content : [];
    const { $from } = editor.state.selection;
    const topIndex = $from.index(0);
    if (topIndex <= 0 || topIndex >= content.length) return;
    onSplitChapter(content.slice(0, topIndex), content.slice(topIndex));
  };

  if (!editor) {
    return <div className="p-8 text-sm text-slate-400">正在初始化 Word 編輯器…</div>;
  }

  const currentFontFamily = (editor.getAttributes('textStyle').fontFamily as string) ?? '';
  const currentFontSize = (editor.getAttributes('textStyle').fontSize as string) ?? '11pt';
  const currentLineHeight =
    (editor.getAttributes('paragraph').lineHeight as string) ||
    (editor.getAttributes('heading').lineHeight as string) ||
    '1.5';

  const stepFontSize = (delta: 1 | -1) => {
    const idx = FONT_SIZES.indexOf(currentFontSize);
    const baseIdx = idx === -1 ? 2 : idx;
    const nextIdx = Math.max(0, Math.min(FONT_SIZES.length - 1, baseIdx + delta));
    editor.chain().focus().setFontSize(FONT_SIZES[nextIdx]).run();
  };

  const pageGapPx = 20;
  const pageCount = paginatedCount;
  const totalStackHeightPx = pageCount * paperMinHeightPx + (pageCount - 1) * pageGapPx;

  const activeTheme = resolveStyleTheme(styleTheme);
  const activeThemePreset = DOCUMENT_STYLE_THEMES[activeTheme];

  return (
    <EditorContext.Provider
      value={{
        edition,
        choiceStyle,
        styleTheme: activeTheme,
        onSendToBoard,
        onSaveToBank,
        onOpenQuestionPicker,
      }}
    >
      <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-white">
        {/* Word-style Grouped Ribbon (Fixed, never scrolls away) */}
        <div className="shrink-0 z-20 border-b border-slate-300 bg-slate-100">
          {/* Top Tab Strip */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-1 border-b border-slate-300 bg-white px-2 sm:px-3 pt-1">
            <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap">
              {leftSidebar && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen((v) => !v)}
                  className={`md:hidden inline-flex items-center gap-1 border px-2 py-1 text-xs font-semibold shrink-0 cursor-pointer ${
                    sidebarOpen
                      ? 'border-indigo-700 bg-indigo-50 text-indigo-800'
                      : 'border-slate-300 bg-slate-50 text-slate-700'
                  }`}
                >
                  <PanelLeft className="h-3.5 w-3.5" />
                  目錄
                </button>
              )}
              {(
                [
                  { id: 'home', label: '常用' },
                  { id: 'insert', label: '插入' },
                  { id: 'layout', label: '版面配置' },
                  { id: 'view', label: '檢視與檔案' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setRibbonTab(t.id);
                    setRibbonMobileOpen(true);
                    setRibbonDesktopOpen(true);
                  }}
                  className={`border-b-2 px-2.5 sm:px-3.5 py-1 text-xs sm:text-sm font-semibold shrink-0 transition-colors cursor-pointer ${
                    ribbonTab === t.id
                      ? 'border-indigo-700 bg-slate-100 text-indigo-800'
                      : 'border-transparent text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setRibbonMobileOpen((v) => !v)}
                className="md:hidden ml-auto inline-flex items-center gap-1 border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {ribbonMobileOpen ? '收合' : '工具'}
              </button>
            </div>

            <div className="mb-1 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
              {onStyleThemeChange && (
                <div
                  className="flex items-center gap-0.5 border border-slate-300 bg-slate-50 px-1 py-0.5 shrink-0"
                  title="切換講義版型風格（5 種）"
                >
                  <span className="px-1 text-[11px] font-semibold text-slate-500">版型：</span>
                  {DOCUMENT_STYLE_THEME_LIST.map((preset) => {
                    const active = activeTheme === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onStyleThemeChange(preset.id)}
                        title={preset.desc}
                        className={`inline-flex h-6 items-center gap-1 px-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-700 hover:bg-slate-200/70'
                        }`}
                      >
                        <span
                          className="h-2 w-2 border"
                          style={{
                            backgroundColor: preset.swatchBg,
                            borderColor: preset.swatchAccent,
                          }}
                        />
                        {preset.shortName}
                      </button>
                    );
                  })}
                </div>
              )}

              {onOpenQuestionPicker && (
                <button
                  type="button"
                  onClick={() => onOpenQuestionPicker({ defaultAs: 'exercise' })}
                  className={`inline-flex h-7 shrink-0 items-center gap-1 border px-2.5 text-xs font-bold transition-all cursor-pointer ${
                    questionPickerOpen
                      ? 'border-indigo-900 bg-indigo-700 text-white'
                      : 'lectern-gradient-btn border-slate-900 text-white'
                  }`}
                >
                  <BookPlus className="h-3.5 w-3.5" />
                  插入自選題
                </button>
              )}

              <div className="flex items-center border border-slate-300 bg-slate-100 p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onEditionChange('student')}
                  className={`inline-flex h-6 items-center gap-1 px-2 text-xs font-medium transition-colors cursor-pointer ${
                    edition === 'student' ? 'bg-slate-900 text-white' : 'text-slate-700'
                  }`}
                >
                  <EyeOff className="h-3.5 w-3.5" /> 學生版
                </button>
                <button
                  type="button"
                  onClick={() => onEditionChange('teacher')}
                  className={`inline-flex h-6 items-center gap-1 px-2 text-xs font-medium transition-colors cursor-pointer ${
                    edition === 'teacher' ? 'bg-indigo-700 text-white' : 'text-slate-700'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" /> 教師版
                </button>
              </div>

              <button
                type="button"
                onClick={() => setRibbonDesktopOpen((v) => !v)}
                title={ribbonDesktopOpen ? '收合工具列以加大編輯區' : '展開工具列'}
                className="hidden md:inline-flex h-7 items-center gap-1 border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold text-slate-600 hover:border-slate-900 hover:text-slate-900 shrink-0 cursor-pointer"
              >
                {ribbonDesktopOpen ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" /> 收合
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" /> 工具列
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Ribbon Grouped Body (Single slim scrollable row, collapsible) */}
          <div
            className={`${ribbonMobileOpen ? 'flex' : 'hidden'} ${
              ribbonDesktopOpen ? 'md:flex' : 'md:hidden'
            } flex-nowrap items-center gap-1.5 px-3 py-1 text-xs overflow-x-auto`}
          >
            {ribbonTab === 'home' && (
              <>
                <RibbonGroup label="復原">
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().undo().run()}
                    disabled={!editor.can().undo()}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                    title="復原 (Ctrl+Z)"
                  >
                    <Undo2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().redo().run()}
                    disabled={!editor.can().redo()}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                    title="重做 (Ctrl+Y)"
                  >
                    <Redo2 className="h-4 w-4" />
                  </button>
                </RibbonGroup>

                <RibbonGroup label="字型">
                  <select
                    value={currentFontFamily}
                    onChange={(e) => {
                      if (e.target.value) editor.chain().focus().setFontFamily(e.target.value).run();
                      else editor.chain().focus().unsetFontFamily().run();
                    }}
                    className="h-9 w-40 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
                    title="字型"
                  >
                    {FONT_FAMILIES.map((f) => (
                      <option key={f.label} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={currentFontSize}
                    onChange={(e) => editor.chain().focus().setFontSize(e.target.value).run()}
                    className="h-9 w-22 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-800"
                    title="字體大小"
                  >
                    {FONT_SIZES.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz.replace('pt', '')} pt
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => stepFontSize(1)}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
                    title="放大字體"
                  >
                    <AArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepFontSize(-1)}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
                    title="縮小字體"
                  >
                    <AArrowDown className="h-4 w-4" />
                  </button>

                  <div className="flex items-center gap-0.5 rounded-md border border-slate-300 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleBold().run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive('bold') ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="粗體 (Ctrl+B)"
                    >
                      <Bold className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleItalic().run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive('italic') ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="斜體 (Ctrl+I)"
                    >
                      <Italic className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleUnderline().run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive('underline') ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="底線 (Ctrl+U)"
                    >
                      <UnderlineIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleStrike().run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive('strike') ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="刪除線"
                    >
                      <Strikethrough className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleSuperscript().run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive('superscript') ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="上標"
                    >
                      <SuperscriptIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleSubscript().run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive('subscript') ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="下標"
                    >
                      <SubscriptIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().unsetAllMarks().run()}
                      className="flex h-8 w-8 items-center justify-center rounded hover:bg-slate-100 cursor-pointer"
                      title="清除所有格式"
                    >
                      <Eraser className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => editor.chain().focus().setColor(c).run()}
                        className="h-6 w-6 rounded-full border border-slate-300 cursor-pointer"
                        style={{ backgroundColor: c }}
                        title={`文字顏色 ${c}`}
                      />
                    ))}
                    <input
                      type="color"
                      onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                      className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
                      title="自訂字色"
                    />
                  </div>

                  <div className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1">
                    <Highlighter className="h-4 w-4 text-slate-600" />
                    {HIGHLIGHT_COLORS.map((h) => (
                      <button
                        key={h.value}
                        type="button"
                        onClick={() => editor.chain().focus().toggleHighlight({ color: h.value }).run()}
                        className="h-6 w-6 rounded border border-slate-300 cursor-pointer"
                        style={{ backgroundColor: h.value }}
                        title={`螢光筆：${h.label}`}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().unsetHighlight().run()}
                      className="px-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      無
                    </button>
                  </div>
                </RibbonGroup>

                <RibbonGroup label="段落">
                  <div className="flex items-center gap-0.5 rounded-md border border-slate-300 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().setTextAlign('left').run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive({ textAlign: 'left' }) ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="靠左對齊"
                    >
                      <AlignLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().setTextAlign('center').run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive({ textAlign: 'center' }) ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="置中對齊"
                    >
                      <AlignCenter className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().setTextAlign('right').run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive({ textAlign: 'right' }) ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="靠右對齊"
                    >
                      <AlignRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().setTextAlign('justify').run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive({ textAlign: 'justify' }) ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="左右對齊"
                    >
                      <AlignJustify className="h-4 w-4" />
                    </button>
                    <div className="mx-0.5 h-5 w-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleBulletList().run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive('bulletList') ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="項目符號"
                    >
                      <List className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleOrderedList().run()}
                      className={`flex h-8 w-8 items-center justify-center rounded cursor-pointer ${editor.isActive('orderedList') ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}
                      title="編號清單"
                    >
                      <ListOrdered className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().decreaseIndent().run()}
                      className="flex h-8 w-8 items-center justify-center rounded hover:bg-slate-100 cursor-pointer"
                      title="減少縮排"
                    >
                      <IndentDecrease className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().increaseIndent().run()}
                      className="flex h-8 w-8 items-center justify-center rounded hover:bg-slate-100 cursor-pointer"
                      title="增加縮排"
                    >
                      <IndentIncrease className="h-4 w-4" />
                    </button>
                  </div>

                  <select
                    value={currentLineHeight}
                    onChange={(e) => editor.chain().focus().setLineHeight(e.target.value).run()}
                    className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-800"
                    title="行距"
                  >
                    <option value="1.0">行距 1.0</option>
                    <option value="1.15">行距 1.15</option>
                    <option value="1.5">行距 1.5</option>
                    <option value="2.0">行距 2.0</option>
                  </select>
                </RibbonGroup>

                <RibbonGroup label="樣式">
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().setParagraph().run()}
                    className={`h-9 rounded-md border px-3 text-sm cursor-pointer ${
                      !editor.isActive('heading')
                        ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-800'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    內文
                  </button>
                  {([1, 2, 3] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => editor.chain().focus().toggleHeading({ level: lvl }).run()}
                      className={`h-9 rounded-md border px-3 text-sm cursor-pointer ${
                        editor.isActive('heading', { level: lvl })
                          ? 'border-indigo-600 bg-indigo-50 font-bold text-indigo-800'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      標題 {lvl}
                    </button>
                  ))}
                </RibbonGroup>
              </>
            )}

            {ribbonTab === 'insert' && (
              <>
                <RibbonGroup label="表格與插圖">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setTableGridOpen((v) => !v)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      <TableIcon className="h-4 w-4 text-indigo-600" /> 插入表格
                    </button>
                    {tableGridOpen && (
                      <div className="absolute left-0 top-full z-40 mt-1 rounded-lg border border-slate-300 bg-white p-3">
                        <div className="mb-2 text-xs font-semibold text-slate-700">
                          {tableHover.rows} 列 × {tableHover.cols} 欄
                        </div>
                        <div className="grid grid-cols-8 gap-1">
                          {Array.from({ length: 48 }).map((_, idx) => {
                            const r = Math.floor(idx / 8) + 1;
                            const c = (idx % 8) + 1;
                            const active = r <= tableHover.rows && c <= tableHover.cols;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onMouseEnter={() => setTableHover({ rows: r, cols: c })}
                                onClick={() => {
                                  editor
                                    .chain()
                                    .focus()
                                    .insertTable({ rows: r, cols: c, withHeaderRow: true })
                                    .run();
                                  setTableGridOpen(false);
                                }}
                                className={`h-5 w-5 rounded-xs border cursor-pointer ${
                                  active
                                    ? 'border-indigo-600 bg-indigo-200'
                                    : 'border-slate-300 bg-white'
                                }`}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {editor.isActive('table') && (
                    <div className="flex h-9 items-center gap-2 rounded-md border border-indigo-300 bg-indigo-50 px-3 text-sm">
                      <button
                        type="button"
                        onClick={() => editor.chain().focus().addRowAfter().run()}
                        className="font-medium hover:underline cursor-pointer"
                      >
                        +列
                      </button>
                      <button
                        type="button"
                        onClick={() => editor.chain().focus().addColumnAfter().run()}
                        className="font-medium hover:underline cursor-pointer"
                      >
                        +欄
                      </button>
                      <button
                        type="button"
                        onClick={() => editor.chain().focus().deleteTable().run()}
                        className="font-medium text-rose-600 hover:underline cursor-pointer"
                      >
                        刪表
                      </button>
                    </div>
                  )}

                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4 text-indigo-600" /> 圖片
                  </button>
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().setHorizontalRule().run()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
                  >
                    <Minus className="h-4 w-4" /> 分隔線
                  </button>
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().insertContent({ type: 'pageBreak' }).run()}
                    className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
                  >
                    分頁符號
                  </button>
                </RibbonGroup>

                <RibbonGroup label="公式與符號">
                  <button
                    type="button"
                    onClick={() =>
                      editor.chain().focus().insertContent({ type: 'mathInline', attrs: { latex: '' } }).run()
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
                  >
                    <Sigma className="h-4 w-4 text-indigo-600" /> 公式
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSymbolOpen((v) => !v)}
                      className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      Ω 特殊符號
                    </button>
                    {symbolOpen && (
                      <div className="absolute left-0 top-full z-40 mt-1 w-64 rounded-lg border border-slate-300 bg-white p-2.5">
                        <div className="grid grid-cols-7 gap-1">
                          {QUICK_SYMBOLS.map((sym) => (
                            <button
                              key={sym}
                              type="button"
                              onClick={() => {
                                editor.chain().focus().insertContent(sym).run();
                                setSymbolOpen(false);
                              }}
                              className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-sm hover:bg-indigo-50 cursor-pointer"
                            >
                              {sym}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </RibbonGroup>

                <RibbonGroup label="考卷與講義積木">
                  {SLASH_COMMANDS.slice(0, 7).map((cmd) => (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => cmd.run(editor)}
                      className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm hover:border-indigo-500 hover:bg-indigo-50 cursor-pointer"
                    >
                      + {cmd.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSlashOpen((v) => !v)}
                    className="h-9 rounded-md bg-indigo-600 px-3.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    全部積木 (/)
                  </button>
                </RibbonGroup>
              </>
            )}

            {ribbonTab === 'layout' && (
              <>
                <RibbonGroup label="頁面邊界">
                  {(Object.keys(MARGIN_PRESETS) as MarginPreset[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMarginPreset(key)}
                      className={`h-9 rounded-md border px-3 text-sm cursor-pointer ${
                        marginPreset === key
                          ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-800'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                      title={MARGIN_PRESETS[key].desc}
                    >
                      {MARGIN_PRESETS[key].label} ({MARGIN_PRESETS[key].cm}cm)
                    </button>
                  ))}
                </RibbonGroup>

                <RibbonGroup label="方向與大小">
                  <select
                    value={orientation}
                    onChange={(e) => setOrientation(e.target.value as Orientation)}
                    className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm"
                  >
                    <option value="portrait">直向</option>
                    <option value="landscape">橫向</option>
                  </select>
                  <select
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                    className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm"
                  >
                    <option value="A4">A4 (21×29.7cm)</option>
                    <option value="B4">B4 (25×35.3cm)</option>
                    <option value="A5">A5 (14.8×21cm)</option>
                  </select>
                </RibbonGroup>

                <RibbonGroup label="欄數與頁首">
                  <button
                    type="button"
                    onClick={toggleTwoColumns}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm cursor-pointer ${
                      twoColumns
                        ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Columns2 className="h-4 w-4" />
                    {twoColumns ? '雙欄考卷模式' : '單欄模式'}
                  </button>
                  <input
                    type="text"
                    value={pageHeaderText}
                    onChange={(e) => setPageHeaderText(e.target.value)}
                    placeholder="頁首文字（選填）"
                    className="h-9 w-40 rounded-md border border-slate-300 bg-white px-2.5 text-sm"
                  />
                </RibbonGroup>
              </>
            )}

            {ribbonTab === 'view' && (
              <>
                <RibbonGroup label="顯示">
                  <button
                    type="button"
                    onClick={() => setShowRuler((v) => !v)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm cursor-pointer ${
                      showRuler
                        ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-800'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <Ruler className="h-4 w-4" /> 水平尺規
                  </button>
                </RibbonGroup>

                <RibbonGroup label="檔案與章節">
                  {onImportWordClick && (
                    <button
                      type="button"
                      onClick={onImportWordClick}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-800 hover:bg-indigo-50 cursor-pointer"
                    >
                      <FileUp className="h-4 w-4 text-indigo-600" /> 匯入 Word (.docx / .doc)
                    </button>
                  )}
                  {onPrintClick && (
                    <button
                      type="button"
                      onClick={onPrintClick}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-800 hover:bg-indigo-50 cursor-pointer"
                    >
                      <Printer className="h-4 w-4 text-indigo-600" /> 列印 / 匯出 PDF
                    </button>
                  )}
                  {onSplitChapter && (
                    <button
                      type="button"
                      onClick={handleSplitAtCursor}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-sm text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <Scissors className="h-4 w-4" /> 從游標處分割章節
                    </button>
                  )}
                </RibbonGroup>
              </>
            )}
          </div>
        </div>

        {/* Slash Command Palette */}
        {slashOpen && (
          <div className="border-b border-indigo-200 bg-indigo-50 p-3.5">
            <div className="mb-2 flex items-center justify-between text-sm font-medium text-indigo-900">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-4 w-4" /> 選擇要插入的教材積木
                {slashQuery ? `（篩選：${slashQuery}）` : ''}
              </span>
              <button
                type="button"
                onClick={() => setSlashOpen(false)}
                className="text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                關閉
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
              {filteredSlash.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => runSlashItem(item)}
                  className="flex flex-col items-start rounded-md border border-slate-300 bg-white p-2.5 text-left hover:border-indigo-500 hover:bg-indigo-50 cursor-pointer"
                >
                  <span className="text-sm font-semibold text-slate-800">{item.label}</span>
                  <span className="text-xs text-slate-500 line-clamp-1">{item.desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Main Workspace: Collapsible Left Sidebar + Centered Paper Desk */}
        <div className="relative flex flex-1 min-h-0 overflow-hidden">
          {leftSidebar && sidebarOpen && (
            <>
              {/* Mobile Overlay Sidebar */}
              <div className="fixed inset-0 z-40 flex md:hidden">
                <div
                  className="fixed inset-0 bg-slate-950/50"
                  onClick={() => setSidebarOpen(false)}
                  aria-hidden="true"
                />
                <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-slate-300 bg-white p-3 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="text-xs font-extrabold text-slate-900">章節與講義設定</span>
                    <button
                      type="button"
                      onClick={() => setSidebarOpen(false)}
                      className="border border-slate-300 p-1 text-slate-600 hover:border-slate-900 cursor-pointer"
                      aria-label="關閉左側欄"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {leftSidebar}
                </aside>
              </div>
              {/* Desktop Inline Sidebar */}
              <aside className="hidden md:block w-60 shrink-0 overflow-y-auto border-r border-slate-300 bg-white p-3 space-y-4">
                {leftSidebar}
              </aside>
            </>
          )}

          <div className="flex flex-1 flex-col min-w-0 overflow-hidden bg-slate-200">
            {/* Word-style Horizontal Ruler */}
            {showRuler && (
              <div className="hidden md:flex justify-center border-b border-slate-300 bg-slate-100 py-1 overflow-x-auto">
                <div
                  className="relative h-5 border border-slate-300 bg-white flex items-center text-[10px] text-slate-500 select-none"
                  style={{ width: `${Math.round(paperWidthPx * effectiveScale)}px` }}
                >
                  <div
                    className="absolute inset-y-0 left-0 bg-slate-200/80 border-r border-slate-400"
                    style={{ width: `${Math.round(marginCfg.px * effectiveScale)}px` }}
                  />
                  <div
                    className="absolute inset-y-0 right-0 bg-slate-200/80 border-l border-slate-400"
                    style={{ width: `${Math.round(marginCfg.px * effectiveScale)}px` }}
                  />
                  <div className="relative z-10 flex w-full justify-between px-2">
                    {Array.from({ length: Math.floor(paperDims.cmW) + 1 }).map((_, cm) => (
                      <span key={cm} className="font-mono">
                        {cm}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Word-style Centered Paper Desk (page-by-page cards + auto-scales on mobile) */}
            <div
              ref={deskRef}
              onScroll={(e) => {
                const top = e.currentTarget.scrollTop;
                const stride = (paperMinHeightPx + pageGapPx) * effectiveScale;
                if (stride > 0) {
                  const p = Math.min(pageCount, Math.max(1, Math.floor((top + stride * 0.35) / stride) + 1));
                  if (p !== currentPage) setCurrentPage(p);
                }
              }}
              className="flex-1 overflow-auto p-2.5 sm:p-4 flex justify-center items-start"
            >
              <div
                className="relative shrink-0"
                style={{
                  width: `${Math.round(paperWidthPx * effectiveScale)}px`,
                  minHeight: `${Math.round(totalStackHeightPx * effectiveScale)}px`,
                }}
              >
                <div
                  className="relative origin-top-left"
                  style={{
                    width: `${paperWidthPx}px`,
                    minHeight: `${totalStackHeightPx}px`,
                    transform: `scale(${effectiveScale})`,
                  }}
                >
                  {/* Individual Separated Page Cards Background Layer */}
                  <div className="pointer-events-none absolute inset-0 z-0">
                    {Array.from({ length: pageCount }).map((_, idx) => {
                      const pageTop = idx * (paperMinHeightPx + pageGapPx);
                      return (
                        <div key={idx}>
                          <div
                            className={`absolute left-0 right-0 border border-slate-400 shadow-[0_2px_8px_rgba(15,23,42,0.08)] ${activeThemePreset.paperClass}`}
                            style={{
                              top: `${pageTop}px`,
                              height: `${paperMinHeightPx}px`,
                            }}
                          >
                            {twoColumns && (
                              <div
                                className="absolute border-l border-slate-300"
                                style={{
                                  left: `${marginCfg.px + Math.floor((paperWidthPx - marginCfg.px * 2 - EXAM_COLUMN_GAP_PX) / 2) + EXAM_COLUMN_GAP_PX / 2}px`,
                                  top: `${marginCfg.px}px`,
                                  bottom: `${marginCfg.px}px`,
                                }}
                              />
                            )}
                            <div className="absolute right-2 top-2 z-20 border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 shadow-xs">
                              第 {idx + 1} / {pageCount} 頁
                            </div>
                          </div>
                          {idx < pageCount - 1 && (
                            <div
                              className="absolute left-0 right-0 z-20 flex items-center justify-center border-y border-slate-300 bg-slate-200/95"
                              style={{
                                top: `${pageTop + paperMinHeightPx}px`,
                                height: `${pageGapPx}px`,
                              }}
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

                  {/* Continuous Editable Content Layer */}
                  <div
                    ref={paperContentRef}
                    className="relative z-10"
                    style={{ padding: `${marginCfg.px}px` }}
                  >
                    <div
                      className="pointer-events-none absolute border-b border-r border-slate-300"
                      style={{ top: marginCfg.px - 10, left: marginCfg.px - 10, width: 10, height: 10 }}
                    />
                    <div
                      className="pointer-events-none absolute border-b border-l border-slate-300"
                      style={{ top: marginCfg.px - 10, right: marginCfg.px - 10, width: 10, height: 10 }}
                    />

                    {pageHeaderText && (
                      <div className="mb-4 border-b border-slate-200 pb-1 text-right text-xs text-slate-400 select-none">
                        {pageHeaderText}
                      </div>
                    )}

                    <div
                      style={
                        twoColumns
                          ? {
                              width: `${Math.floor((paperWidthPx - marginCfg.px * 2 - EXAM_COLUMN_GAP_PX) / 2)}px`,
                            }
                          : undefined
                      }
                    >
                      <EditorContent
                        editor={editor}
                        className="prose prose-slate max-w-none focus:outline-none [&_.ProseMirror]:min-h-[780px] [&_.ProseMirror]:outline-none [&_.ProseMirror_table]:border-collapse [&_.ProseMirror_table]:w-full [&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-slate-400 [&_.ProseMirror_td]:p-2 [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-slate-400 [&_.ProseMirror_th]:bg-slate-100 [&_.ProseMirror_th]:p-2 [&_.ProseMirror_img]:max-w-full"
                      />
                    </div>

                    {/* Persistent footer after basic exercises for adding custom questions */}
                    <div className="mt-8 border-2 border-dashed border-slate-300 bg-slate-50/90 p-3.5 transition-colors hover:border-indigo-600 print:hidden">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">
                            基礎題目後擴充區（自選題／進階例題）
                          </div>
                          <div className="text-[11px] text-slate-500">
                            可在下方直接新增空白題目，或開啟右側範圍題庫依難度與知識點挑選插入。
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              editor
                                .chain()
                                .focus()
                                .insertContentAt(editor.state.doc.content.size, {
                                  type: 'example',
                                  attrs: { id: `ex-${Math.random().toString(36).slice(2, 8)}`, title: '隨堂例題' },
                                  content: [
                                    {
                                      type: 'paragraph',
                                      content: [{ type: 'text', text: '（請輸入例題題目內容）' }],
                                    },
                                    {
                                      type: 'solution',
                                      attrs: { teacherOnly: true, shortAnswer: '' },
                                      content: [
                                        {
                                          type: 'paragraph',
                                          content: [{ type: 'text', text: '（請輸入教師詳解）' }],
                                        },
                                      ],
                                    },
                                  ],
                                })
                                .run()
                            }
                            className="inline-flex h-8 items-center gap-1 border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:border-slate-900 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            新增空白例題
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              editor
                                .chain()
                                .focus()
                                .insertContentAt(editor.state.doc.content.size, {
                                  type: 'exercise',
                                  attrs: { id: `q-${Math.random().toString(36).slice(2, 8)}`, points: 5 },
                                  content: [
                                    {
                                      type: 'paragraph',
                                      content: [{ type: 'text', text: '（請輸入練習題題幹）' }],
                                    },
                                    { type: 'answerSpace', attrs: { mode: 'lines', amount: 3 } },
                                    {
                                      type: 'solution',
                                      attrs: { teacherOnly: true, shortAnswer: '' },
                                      content: [
                                        { type: 'paragraph', content: [{ type: 'text', text: '參考答案：' }] },
                                      ],
                                    },
                                  ],
                                })
                                .run()
                            }
                            className="inline-flex h-8 items-center gap-1 border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:border-slate-900 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            新增空白練習題
                          </button>
                          {onOpenQuestionPicker && (
                            <button
                              type="button"
                              onClick={() => onOpenQuestionPicker({ defaultAs: 'exercise' })}
                              className="lectern-gradient-btn inline-flex h-8 items-center gap-1.5 border border-slate-900 px-3 text-xs font-bold text-white cursor-pointer"
                            >
                              <BookPlus className="h-3.5 w-3.5" />
                              插入自選題（開啟右側題庫）
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {rightDrawer && (
            <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/50 md:static md:inset-auto md:z-auto md:bg-transparent">
              {rightDrawer}
            </div>
          )}
        </div>

        {/* Word-style Bottom Status Bar with Page Navigator */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 bg-slate-100 px-3 sm:px-4 py-1 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {leftSidebar && (
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                className="border border-slate-300 bg-white px-2 py-0.5 font-medium hover:bg-slate-50 cursor-pointer"
              >
                {sidebarOpen ? '隱藏目錄' : '顯示目錄'}
              </button>
            )}
            <span className="font-semibold text-indigo-700">
              第 {currentPage} / {pageCount} 頁
            </span>
            {pageCount > 1 && (
              <div className="hidden sm:flex items-center gap-1">
                {Array.from({ length: Math.min(pageCount, 10) }).map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      const el = deskRef.current;
                      if (!el) return;
                      const top = i * (paperMinHeightPx + pageGapPx) * effectiveScale;
                      el.scrollTo({ top, behavior: 'smooth' });
                      setCurrentPage(i + 1);
                    }}
                    className={`h-5 px-1.5 text-[11px] font-bold border cursor-pointer ${
                      currentPage === i + 1
                        ? 'border-indigo-700 bg-indigo-700 text-white'
                        : 'border-slate-300 bg-white text-slate-600 hover:border-slate-900'
                    }`}
                  >
                    P{i + 1}
                  </button>
                ))}
              </div>
            )}
            <span>字數：{wordCount}</span>
            <span className="hidden md:inline">
              {paperSize} {orientation === 'portrait' ? '直向' : '橫向'} · {marginCfg.label}
            </span>
            <span>{edition === 'teacher' ? '教師版' : '學生版'}</span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            {isCompactDesk ? (
              <span className="font-semibold text-indigo-700">
                自動縮放 {Math.round(effectiveScale * 100)}%
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(70, z - 10))}
                  className="p-0.5 hover:bg-slate-200 cursor-pointer"
                  title="縮小"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="w-10 text-center font-semibold">{zoom}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(150, z + 10))}
                  className="p-0.5 hover:bg-slate-200 cursor-pointer"
                  title="放大"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </EditorContext.Provider>
  );
}

export type { Editor };
