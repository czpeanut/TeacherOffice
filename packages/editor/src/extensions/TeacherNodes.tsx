import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Node, mergeAttributes, type Editor } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import {
  ArrowDown,
  ArrowUp,
  BookPlus,
  BookmarkPlus,
  Copy,
  Eye,
  EyeOff,
  ListPlus,
  Plus,
  Presentation,
  Sigma,
  Trash2,
} from 'lucide-react';
import { looksLikeMermaidFlowchart, mermaidToSvg, renderMathToHtml, scopeSvgIds } from '@lectern/math';
import { useEditorContext } from '../EditorContext.js';
import { resolveStyleTheme } from '../themePresets.js';
import {
  ExamHeaderBody,
  ExamQuestionShell,
  ExamSectionBar,
  FloatTools,
  ensureExamCss,
} from './examViews.js';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** 題庫文字常見的 <u>畫線</u>、<i>、<b>、<br> 保留為 HTML，其餘仍跳脫 */
function allowInlineTags(html: string): string {
  return html
    .replace(/&lt;(\/?)(u|ins|b|strong|i|em)&gt;/g, '<$1$2>')
    .replace(/&lt;br\s*\/?&gt;/g, '<br>');
}

function renderInlineMathText(raw: string): string {
  const tokens: string[] = [];
  const regex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(allowInlineTags(escapeHtml(raw.slice(lastIdx, match.index))));
    }
    const latex = (match[1] ?? match[2] ?? '').trim();
    tokens.push(renderMathToHtml(latex, { displayMode: false }));
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < raw.length) {
    tokens.push(allowInlineTags(escapeHtml(raw.slice(lastIdx))));
  }
  return tokens.join('');
}

export function MathEditableText({
  value,
  onChange,
  placeholder,
  className = '',
  inputClassName = '',
  align = 'left',
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  align?: 'left' | 'center';
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <input
        type="text"
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            setEditing(false);
          }
        }}
        placeholder={placeholder}
        className={inputClassName || className}
      />
    );
  }
  return (
    <button
      data-lp-content=""
      type="button"
      onClick={() => setEditing(true)}
      title="點擊編輯（支援 $LaTeX$ 公式）"
      className={`${className} ${align === 'center' ? 'text-center justify-center' : 'text-left'} cursor-text`}
    >
      {value ? (
        <span dangerouslySetInnerHTML={{ __html: renderInlineMathText(value) }} />
      ) : (
        <span data-lp-chrome="" className="text-slate-400">{placeholder ?? '點擊輸入…'}</span>
      )}
    </button>
  );
}

function genId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

const INTERACTIVE_VIEW_OPTIONS = {
  stopEvent: ({ event }: { event: Event }) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(
      target.closest('input, textarea, select, button, math-field, [data-stop-pm="true"]'),
    );
  },
};

function findTopLevelSpan(editor: Editor, pos: number): { index: number; from: number; to: number } | null {
  let result: { index: number; from: number; to: number } | null = null;
  editor.state.doc.forEach((child, offset, index) => {
    if (result) return;
    const end = offset + child.nodeSize;
    if (pos >= offset && pos < end) {
      result = { index, from: offset, to: end };
    }
  });
  return result;
}

function moveTopLevelNode(
  editor: Editor,
  getPos: (() => number | undefined) | boolean,
  direction: -1 | 1,
) {
  const pos = typeof getPos === 'function' ? getPos() : undefined;
  if (typeof pos !== 'number') return;
  const spans: Array<{ from: number; to: number; node: typeof editor.state.doc }> = [];
  let targetIdx = -1;
  editor.state.doc.forEach((child, offset, index) => {
    const end = offset + child.nodeSize;
    spans.push({ from: offset, to: end, node: child });
    if (pos >= offset && pos < end) {
      targetIdx = index;
    }
  });
  if (targetIdx < 0) return;
  const swapIdx = targetIdx + direction;
  if (swapIdx < 0 || swapIdx >= spans.length) return;
  const firstIdx = Math.min(targetIdx, swapIdx);
  const secondIdx = Math.max(targetIdx, swapIdx);
  const first = spans[firstIdx];
  const second = spans[secondIdx];
  const tr = editor.state.tr.replaceWith(first.from, second.to, [second.node, first.node]);
  editor.view.dispatch(tr);
}

function insertBlockAfterTopLevel(
  editor: Editor,
  getPos: (() => number | undefined) | boolean,
  blockJson: Record<string, unknown>,
) {
  const pos = typeof getPos === 'function' ? getPos() : undefined;
  if (typeof pos !== 'number') {
    editor.chain().focus().insertContentAt(editor.state.doc.content.size, blockJson).run();
    return;
  }
  const span = findTopLevelSpan(editor, pos);
  const insertPos = span ? span.to : editor.state.doc.content.size;
  editor.chain().focus().insertContentAt(insertPos, blockJson).run();
}

function createBlankExampleNode(): Record<string, unknown> {
  return {
    type: 'example',
    attrs: { id: genId('ex'), title: '隨堂例題' },
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '（請點此輸入例題題目，支援數學式或圖表）' }],
      },
      {
        type: 'solution',
        attrs: { teacherOnly: true, shortAnswer: '' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '（請輸入教師詳解）' }] }],
      },
    ],
  };
}

function createBlankExerciseNode(): Record<string, unknown> {
  return {
    type: 'exercise',
    attrs: { id: genId('q'), points: 5 },
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '（請點此輸入練習題題幹）' }],
      },
      {
        type: 'answerSpace',
        attrs: { mode: 'lines', amount: 3 },
      },
      {
        type: 'solution',
        attrs: { teacherOnly: true, shortAnswer: '' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '參考答案：' }] }],
      },
    ],
  };
}

// 1. ExamHeader
function ExamHeaderView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { styleTheme } = useEditorContext();
  ensureExamCss();
  const showStudentFields = Boolean(node.attrs.showStudentFields);
  const showScoreBox = Boolean(node.attrs.showScoreBox);

  return (
    <NodeViewWrapper className="lp-hover-scope relative my-2 text-slate-900" contentEditable={false}>
      <FloatTools className="-top-6">
        <span className="px-1 text-slate-400">考卷抬頭</span>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showStudentFields}
            onChange={(e) => updateAttributes({ showStudentFields: e.target.checked })}
          />
          班級座號欄
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={showScoreBox}
            onChange={(e) => updateAttributes({ showScoreBox: e.target.checked })}
          />
          得分欄
        </label>
        <button type="button" onClick={deleteNode} className="p-0.5 text-rose-500 cursor-pointer" title="刪除抬頭">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </FloatTools>
      <ExamHeaderBody
        theme={resolveStyleTheme(styleTheme)}
        f={{
          schoolName: (node.attrs.schoolName as string) ?? '',
          examTitle: (node.attrs.examTitle as string) ?? '',
          subjectLabel: (node.attrs.subjectLabel as string) ?? '',
          showStudentFields,
          showScoreBox,
        }}
        update={updateAttributes}
      />
    </NodeViewWrapper>
  );
}

export const ExamHeaderExtension = Node.create({
  name: 'examHeader',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      schoolName: { default: '' },
      examTitle: { default: '' },
      subjectLabel: { default: '' },
      showStudentFields: { default: true },
      showScoreBox: { default: true },
      bindingLine: { default: false },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="exam-header"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'exam-header' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ExamHeaderView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 1b. TitleBar (講義標題列 — 5 種美編結構風格)
function TitleBarView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { styleTheme } = useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  const unitLabel = (node.attrs.unitLabel as string) ?? '單元 1';
  const title = (node.attrs.title as string) ?? '';
  const subtitle = (node.attrs.subtitle as string) ?? '';

  const deleteBtn = (
    <button
      type="button"
      onClick={deleteNode}
      className="rounded p-0.5 text-rose-500 hover:bg-rose-50 cursor-pointer print:hidden"
      title="刪除標題列"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );

  if (st === 'magazine') {
    return (
      <NodeViewWrapper className="my-4 py-3 text-stone-900" contentEditable={false}>
        <div className="mb-1 flex justify-end print:hidden">{deleteBtn}</div>
        <div className="flex items-center gap-5">
          <input
            type="text"
            value={unitLabel}
            onChange={(e) => updateAttributes({ unitLabel: e.target.value })}
            placeholder="01"
            className="w-24 shrink-0 bg-transparent text-center font-serif text-4xl font-bold tracking-tight text-stone-900 focus:outline-none"
          />
          <div className="h-14 w-px shrink-0 bg-stone-400" />
          <div className="min-w-0 flex-1 space-y-1">
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder="輸入單元主標題"
              className="w-full bg-transparent font-serif text-xl font-bold tracking-wide text-stone-950 focus:outline-none"
            />
            <input
              type="text"
              value={subtitle}
              onChange={(e) => updateAttributes({ subtitle: e.target.value })}
              placeholder="副標／年級與科目資訊"
              className="w-full bg-transparent text-xs tracking-widest uppercase text-stone-500 focus:outline-none"
            />
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  if (st === 'notebook') {
    return (
      <NodeViewWrapper
        className="relative my-4 border-2 border-slate-800 bg-[#fef9e7] p-1.5 shadow-[4px_4px_0px_#1e293b]"
        contentEditable={false}
      >
        <div className="pointer-events-none absolute -top-2 -left-3 h-4 w-10 -rotate-12 border border-amber-300/80 bg-amber-100/80" />
        <div className="pointer-events-none absolute -top-2 -right-3 h-4 w-10 rotate-12 border border-amber-300/80 bg-amber-100/80" />
        <div className="border-2 border-dashed border-slate-700 px-4 py-2.5">
          <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400 print:hidden">
            <span>筆記卡標題列</span>
            {deleteBtn}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <input
                type="text"
                value={unitLabel}
                onChange={(e) => updateAttributes({ unitLabel: e.target.value })}
                placeholder="單元 1"
                className="w-20 shrink-0 rounded-full border-2 border-slate-800 bg-amber-200 px-2 py-0.5 text-center text-xs font-bold text-slate-900 focus:outline-none"
              />
              <input
                type="text"
                value={title}
                onChange={(e) => updateAttributes({ title: e.target.value })}
                placeholder="輸入單元主標題"
                className="min-w-0 flex-1 bg-transparent text-lg font-extrabold tracking-wide text-slate-900 focus:outline-none"
              />
            </div>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => updateAttributes({ subtitle: e.target.value })}
              placeholder="日期／年級科目"
              className="w-44 bg-transparent text-right text-xs font-semibold text-slate-600 focus:outline-none"
            />
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  if (st === 'textbook') {
    return (
      <NodeViewWrapper
        className="my-3 flex overflow-hidden rounded-md border border-cyan-900 bg-white"
        contentEditable={false}
      >
        <div className="flex w-28 shrink-0 flex-col items-center justify-center bg-cyan-900 px-2 py-3 text-white">
          <span className="text-[10px] tracking-widest opacity-75">UNIT</span>
          <input
            type="text"
            value={unitLabel}
            onChange={(e) => updateAttributes({ unitLabel: e.target.value })}
            placeholder="01"
            className="w-full bg-transparent text-center text-lg font-extrabold text-white focus:outline-none"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-cyan-800/30 bg-cyan-50 px-3 py-1">
            <input
              type="text"
              value={subtitle}
              onChange={(e) => updateAttributes({ subtitle: e.target.value })}
              placeholder="年級／科目／章節資訊"
              className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-cyan-950 focus:outline-none"
            />
            {deleteBtn}
          </div>
          <div className="flex flex-1 items-center bg-cyan-50/40 px-3 py-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder="輸入單元主標題"
              className="w-full bg-transparent text-lg font-bold text-slate-900 focus:outline-none"
            />
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  if (st === 'academic') {
    return (
      <NodeViewWrapper className="my-4 pb-2 text-slate-950" contentEditable={false}>
        <div className="flex justify-end print:hidden">{deleteBtn}</div>
        <div className="flex items-baseline justify-center gap-2 border-b border-slate-800 pb-2 text-center">
          <input
            type="text"
            value={unitLabel}
            onChange={(e) => updateAttributes({ unitLabel: e.target.value })}
            placeholder="單元 1"
            className="w-20 bg-transparent text-right font-serif text-base font-bold text-slate-700 focus:outline-none"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            placeholder="輸入正式講義／試題主標題"
            className="min-w-0 flex-1 bg-transparent text-center font-serif text-xl font-bold text-slate-950 focus:outline-none"
          />
        </div>
        <div className="mt-1 flex justify-end">
          <input
            type="text"
            value={subtitle}
            onChange={(e) => updateAttributes({ subtitle: e.target.value })}
            placeholder="課程／學期／編製資訊"
            className="w-64 bg-transparent text-right font-serif text-xs text-slate-600 focus:outline-none"
          />
        </div>
      </NodeViewWrapper>
    );
  }

  // Default: 'buxiban' (台式補習班經典雙線方印框)
  return (
    <NodeViewWrapper
      className="my-3 border-2 border-slate-900 bg-white p-1 text-slate-950"
      contentEditable={false}
    >
      <div className="border border-slate-900 px-3 py-2">
        <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400 print:hidden">
          <span>標題列（補習班經典）</span>
          {deleteBtn}
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="w-16 shrink-0 border-2 border-slate-900 p-0.5">
            <input
              type="text"
              value={unitLabel}
              onChange={(e) => updateAttributes({ unitLabel: e.target.value })}
              placeholder="單元 1"
              className="w-full border border-slate-900 bg-white py-1 text-center text-xs font-bold text-slate-950 focus:outline-none"
            />
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            placeholder="輸入單元／講義主標題（例：乘法公式與多項式）"
            className="min-w-0 flex-1 bg-transparent text-center text-lg font-extrabold text-slate-950 focus:outline-none"
          />
          <div className="w-40 shrink-0 border-l border-slate-900 pl-2.5">
            <input
              type="text"
              value={subtitle}
              onChange={(e) => updateAttributes({ subtitle: e.target.value })}
              placeholder="年級｜科目｜教師"
              className="w-full bg-transparent text-left text-xs font-medium text-slate-700 focus:outline-none"
            />
          </div>
        </div>
      </div>
    </NodeViewWrapper>
  );
}

export const TitleBarExtension = Node.create({
  name: 'titleBar',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      unitLabel: { default: '單元 1' },
      title: { default: '' },
      subtitle: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="title-bar"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'title-bar' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TitleBarView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 1c. SubtitleBar (講義副標列 — 5 種美編結構風格)
function SubtitleBarView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { styleTheme, examMode } = useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  if (examMode) {
    ensureExamCss();
    return (
      <ExamSectionBar
        theme={st}
        node={node}
        updateAttributes={updateAttributes}
        deleteButton={
          <button type="button" onClick={deleteNode} className="p-0.5 text-rose-500 cursor-pointer" title="刪除大題列">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        }
      />
    );
  }
  const tag = (node.attrs.tag as string) ?? '壹';
  const title = (node.attrs.title as string) ?? '';
  const note = (node.attrs.note as string) ?? '';

  const deleteBtn = (
    <button
      type="button"
      onClick={deleteNode}
      className="p-0.5 text-rose-500 hover:bg-rose-50 cursor-pointer print:hidden"
      title="刪除副標列"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );

  if (st === 'magazine') {
    return (
      <NodeViewWrapper className="my-4 border-b border-stone-400 pb-1.5" contentEditable={false}>
        <div className="flex items-center justify-between">
          <input
            type="text"
            value={tag}
            onChange={(e) => updateAttributes({ tag: e.target.value })}
            placeholder="SECTION 01"
            className="w-28 bg-transparent text-[11px] font-semibold tracking-widest uppercase text-stone-500 focus:outline-none"
          />
          {deleteBtn}
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <MathEditableText
            value={title}
            onChange={(val) => updateAttributes({ title: val })}
            placeholder="輸入雜誌風段落標題"
            className="min-w-0 flex-1 bg-transparent font-serif text-lg font-bold text-stone-900 focus:outline-none"
          />
          <input
            type="text"
            value={note}
            onChange={(e) => updateAttributes({ note: e.target.value })}
            placeholder="備註"
            className="w-28 bg-transparent text-right text-xs text-stone-500 focus:outline-none"
          />
        </div>
      </NodeViewWrapper>
    );
  }

  if (st === 'notebook') {
    return (
      <NodeViewWrapper className="my-3.5 flex items-center justify-between gap-2" contentEditable={false}>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="text"
            value={tag}
            onChange={(e) => updateAttributes({ tag: e.target.value })}
            placeholder="壹"
            className="w-12 shrink-0 border-2 border-slate-800 bg-amber-200 px-1.5 py-0.5 text-center text-xs font-bold text-slate-900 focus:outline-none"
          />
          <MathEditableText
            value={title}
            onChange={(val) => updateAttributes({ title: val })}
            placeholder="輸入重點標題"
            className="min-w-0 flex-1 bg-gradient-to-b from-transparent via-transparent to-amber-200/80 px-1 text-base font-extrabold text-slate-900 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={note}
            onChange={(e) => updateAttributes({ note: e.target.value })}
            placeholder="備註"
            className="w-24 bg-transparent text-right text-xs text-slate-600 focus:outline-none"
          />
          {deleteBtn}
        </div>
      </NodeViewWrapper>
    );
  }

  if (st === 'textbook') {
    return (
      <NodeViewWrapper
        className="my-3.5 flex items-center justify-between gap-3 border-b-2 border-cyan-800 pb-1.5"
        contentEditable={false}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <input
            type="text"
            value={tag}
            onChange={(e) => updateAttributes({ tag: e.target.value })}
            placeholder="1"
            className="h-8 w-8 shrink-0 bg-cyan-800 text-center text-xs font-bold text-white focus:outline-none"
          />
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={note}
              onChange={(e) => updateAttributes({ note: e.target.value })}
              placeholder="STEP / 重點提示"
              className="block w-full bg-transparent text-[10px] font-bold tracking-wider uppercase text-cyan-800 focus:outline-none"
            />
            <MathEditableText
              value={title}
              onChange={(val) => updateAttributes({ title: val })}
              placeholder="輸入模組化段落標題"
              className="w-full bg-transparent text-base font-bold text-slate-900 focus:outline-none"
            />
          </div>
        </div>
        {deleteBtn}
      </NodeViewWrapper>
    );
  }

  if (st === 'academic') {
    return (
      <NodeViewWrapper className="my-3.5 flex items-baseline justify-between gap-2" contentEditable={false}>
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5 font-serif">
          <span className="font-bold text-slate-900">[</span>
          <input
            type="text"
            value={tag}
            onChange={(e) => updateAttributes({ tag: e.target.value })}
            placeholder="壹"
            className="w-8 bg-transparent text-center font-bold text-slate-900 focus:outline-none"
          />
          <span className="font-bold text-slate-900">]</span>
          <MathEditableText
            value={title}
            onChange={(val) => updateAttributes({ title: val })}
            placeholder="輸入學術章節標題"
            className="min-w-0 flex-1 bg-transparent text-base font-bold text-slate-950 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={note}
            onChange={(e) => updateAttributes({ note: e.target.value })}
            placeholder="備註"
            className="w-24 bg-transparent text-right font-serif text-xs text-slate-500 focus:outline-none"
          />
          {deleteBtn}
        </div>
      </NodeViewWrapper>
    );
  }

  // Default: 'buxiban' (台式補習班梯形標籤＋雙底線)
  return (
    <NodeViewWrapper
      className="my-3.5 flex items-end justify-between gap-2 border-b-4 border-double border-slate-900 pb-1"
      contentEditable={false}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <input
          type="text"
          value={tag}
          onChange={(e) => updateAttributes({ tag: e.target.value })}
          placeholder="壹"
          className="w-16 shrink-0 bg-slate-900 py-0.5 pl-2 pr-3 text-center text-xs font-bold text-white [clip-path:polygon(0_0,85%_0,100%_100%,0_100%)] focus:outline-none"
        />
        <MathEditableText
          value={title}
          onChange={(val) => updateAttributes({ title: val })}
          placeholder="輸入副標題（例：核心觀念整理）"
          className="min-w-0 flex-1 bg-transparent text-base font-extrabold text-slate-950 focus:outline-none"
        />
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={note}
          onChange={(e) => updateAttributes({ note: e.target.value })}
          placeholder="備註／頁碼"
          className="w-28 bg-transparent text-right text-xs text-slate-600 focus:outline-none"
        />
        {deleteBtn}
      </div>
    </NodeViewWrapper>
  );
}

export const SubtitleBarExtension = Node.create({
  name: 'subtitleBar',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      tag: { default: '壹' },
      title: { default: '' },
      note: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="subtitle-bar"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'subtitle-bar' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(SubtitleBarView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 2. Cloze (行內填空)
function ClozeView({ node, updateAttributes }: NodeViewProps) {
  const { edition } = useEditorContext();
  const answer = (node.attrs.answer as string) ?? '答案';
  const index = node.attrs.index as number | undefined;
  const [editing, setEditing] = useState(false);

  return (
    <NodeViewWrapper as="span" className="relative inline-block mx-1 align-baseline">
      <span
        onClick={() => setEditing((v) => !v)}
        className={`inline-flex min-w-[4rem] items-center border-b-2 border-slate-700 px-2 py-0.5 text-sm cursor-pointer ${
          edition === 'teacher' ? 'text-[#12766e]' : 'text-transparent select-none'
        }`}
        title="點擊編輯填空答案"
      >
        {index ? <span className="mr-1 text-xs text-slate-600 select-text">({index})</span> : null}
        {/* 兩版都排入答案文字（學生版透明），底線長度與換行位置才會一致 */}
        {answer}
      </span>
      {editing && (
        <div
          className="absolute left-0 top-full z-40 mt-1 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
          contentEditable={false}
        >
          <input
            type="text"
            value={answer}
            onChange={(e) => updateAttributes({ answer: e.target.value })}
            placeholder="填空答案"
            className="w-32 rounded border border-slate-300 px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="number"
            min={1}
            value={index ?? ''}
            onChange={(e) =>
              updateAttributes({ index: e.target.value ? Number(e.target.value) : undefined })
            }
            placeholder="編號"
            className="w-14 rounded border border-slate-300 px-1.5 py-1 text-xs focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded bg-indigo-600 px-2 py-1 text-xs text-white cursor-pointer"
          >
            完成
          </button>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const ClozeExtension = Node.create({
  name: 'cloze',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      answer: { default: '答案' },
      index: { default: undefined },
      widthCh: { default: 8 },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-type="cloze"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'cloze' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ClozeView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 3. Zhuyin (注音標註)
function ZhuyinView({ node, updateAttributes }: NodeViewProps) {
  const base = (node.attrs.base as string) ?? '字';
  const bopomofo = (node.attrs.bopomofo as string) ?? 'ㄗˋ';
  const [editing, setEditing] = useState(false);

  return (
    <NodeViewWrapper as="span" className="relative inline-block mx-0.5 align-baseline">
      <ruby
        onClick={() => setEditing((v) => !v)}
        className="cursor-pointer px-0.5 hover:bg-amber-50"
      >
        {base}
        <rt className="text-[10px] text-slate-600">{bopomofo}</rt>
      </ruby>
      {editing && (
        <div
          className="absolute left-0 top-full z-40 mt-1 flex items-center gap-1.5 border border-slate-300 bg-white p-2 shadow-lg"
          contentEditable={false}
        >
          <input
            type="text"
            value={base}
            onChange={(e) => updateAttributes({ base: e.target.value })}
            placeholder="國字"
            className="w-16 border border-slate-300 px-2 py-1 text-xs"
          />
          <input
            type="text"
            value={bopomofo}
            onChange={(e) => updateAttributes({ bopomofo: e.target.value })}
            placeholder="注音"
            className="w-20 border border-slate-300 px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="bg-indigo-600 px-2 py-1 text-xs text-white cursor-pointer"
          >
            好
          </button>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const ZhuyinExtension = Node.create({
  name: 'zhuyin',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      base: { default: '字' },
      bopomofo: { default: 'ㄗˋ' },
      vertical: { default: false },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-type="zhuyin"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'zhuyin' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ZhuyinView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 4. AnswerSpace (作答空間)
function AnswerSpaceView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  // 教師版與學生版保留同樣的作答空間，兩版頁數與題目位置才會一致
  const mode = (node.attrs.mode as string) ?? 'lines';
  const amount = Number(node.attrs.amount ?? 4);

  return (
    <NodeViewWrapper
      className="my-2 border border-dashed border-slate-300 bg-white p-3"
      contentEditable={false}
    >
      <div data-lp-chrome="" className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>作答空間</span>
        <div className="flex items-center gap-2">
          <select
            value={mode}
            onChange={(e) => updateAttributes({ mode: e.target.value })}
            className="border border-slate-200 px-1.5 py-0.5 text-xs text-slate-600"
          >
            <option value="lines">空白行</option>
            <option value="cm">公分留白</option>
            <option value="grid-chinese">作文方格紙</option>
            <option value="four-line-english">英文四線格</option>
          </select>
          <input
            type="number"
            min={1}
            max={20}
            value={amount}
            onChange={(e) => updateAttributes({ amount: Number(e.target.value) || 1 })}
            className="w-12 border border-slate-200 px-1.5 py-0.5 text-xs text-slate-600"
          />
          <button type="button" onClick={deleteNode} className="text-rose-500 cursor-pointer">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {mode === 'grid-chinese' ? (
        <div className="grid grid-cols-10 gap-0.5">
          {Array.from({ length: Math.min(amount * 10, 60) }).map((_, i) => (
            <div key={i} className="aspect-square border border-slate-500" />
          ))}
        </div>
      ) : mode === 'four-line-english' ? (
        <div className="space-y-3">
          {Array.from({ length: Math.min(amount, 8) }).map((_, i) => (
            <div key={i} className="space-y-1.5 border-y border-slate-800 py-1.5">
              <div className="border-b border-dashed border-slate-500" />
              <div className="border-b border-dashed border-slate-400" />
            </div>
          ))}
        </div>
      ) : (
        <div style={{ height: `${Math.max(amount, 1) * (mode === 'cm' ? 37 : 26)}px` }} />
      )}
    </NodeViewWrapper>
  );
}

export const AnswerSpaceExtension = Node.create({
  name: 'answerSpace',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      mode: { default: 'lines' },
      amount: { default: 4 },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="answer-space"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'answer-space' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(AnswerSpaceView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 5. Choices (選擇題選項)
interface ChoiceItem {
  id: string;
  text?: string;
  content?: Array<{ text?: string }>;
  isCorrect?: boolean;
}

function getChoiceText(item: ChoiceItem): string {
  if (typeof item.text === 'string') return item.text;
  if (Array.isArray(item.content)) {
    return item.content.map((c) => c.text ?? '').join('');
  }
  return '';
}

function ChoicesView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { edition, choiceStyle } = useEditorContext();
  ensureExamCss();
  const columns = Number(node.attrs.columns ?? 2);
  const items = (node.attrs.items as ChoiceItem[]) ?? [
    { id: 'a', text: '選項一', isCorrect: true },
    { id: 'b', text: '選項二', isCorrect: false },
    { id: 'c', text: '選項三', isCorrect: false },
    { id: 'd', text: '選項四', isCorrect: false },
  ];

  const getLabel = (idx: number) =>
    choiceStyle === 'numeric' ? `(${idx + 1})` : `(${String.fromCharCode(65 + idx)})`;

  const updateItem = (idx: number, patch: Partial<ChoiceItem>) => {
    const next = items.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    updateAttributes({ items: next });
  };

  // 台灣考卷慣例：選項不加框，一列一個、兩個或四個
  return (
    <NodeViewWrapper className="lp-hover-scope relative my-0.5" contentEditable={false} data-choices-columns={columns}>
      <FloatTools className="-top-6">
        <span className="px-1 text-slate-400">選項排法</span>
        {[1, 2, 4].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => updateAttributes({ columns: n })}
            className={`px-1.5 py-0.5 cursor-pointer ${columns === n ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}
            title={n === 1 ? '一個選項一列' : n === 2 ? '一列兩個選項' : '四個選項同一列'}
          >
            {n === 1 ? '一列一個' : n === 2 ? '一列兩個' : '一列四個'}
          </button>
        ))}
        <button
          type="button"
          onClick={() =>
            updateAttributes({
              items: [...items, { id: genId('opt'), text: `選項 ${items.length + 1}`, isCorrect: false }],
            })
          }
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
        >
          <Plus className="h-3 w-3" /> 選項
        </button>
        <button type="button" onClick={deleteNode} className="p-0.5 text-rose-500 cursor-pointer" title="刪除選項">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </FloatTools>

      <div
        className="grid gap-x-4 gap-y-0.5"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {items.map((item, idx) => {
          const markCorrect = edition === 'teacher' && item.isCorrect;
          return (
            <div key={item.id} className="flex min-w-0 items-baseline gap-1 leading-[1.75]">
              <button
                data-lp-content=""
                type="button"
                onClick={() => updateItem(idx, { isCorrect: !item.isCorrect })}
                className={`shrink-0 cursor-pointer ${markCorrect ? 'text-[#12766e] underline underline-offset-2' : ''}`}
                title="點擊設為正解"
              >
                {getLabel(idx)}
              </button>
              <MathEditableText
                value={getChoiceText(item)}
                onChange={(val) => updateItem(idx, { text: val, content: undefined })}
                placeholder={`選項 ${idx + 1}`}
                className="min-w-0 flex-1 hover:bg-slate-50"
                inputClassName="min-w-0 flex-1 border-b border-slate-400 bg-transparent focus:outline-none"
              />
            </div>
          );
        })}
      </div>
    </NodeViewWrapper>
  );
}

export const ChoicesExtension = Node.create({
  name: 'choices',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      multiple: { default: false },
      columns: { default: 2 },
      items: {
        default: [
          { id: 'a', text: '選項 A', isCorrect: true },
          { id: 'b', text: '選項 B', isCorrect: false },
          { id: 'c', text: '選項 C', isCorrect: false },
          { id: 'd', text: '選項 D', isCorrect: false },
        ],
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="choices"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'choices' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ChoicesView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 6. Solution (教師詳解)
function SolutionView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { edition, styleTheme } = useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  const shortAnswer = (node.attrs.shortAnswer as string) ?? '';
  const showDetail = node.attrs.showDetail !== false;
  const [editingShort, setEditingShort] = useState(false);

  // 學生版與教師版版面必須完全一致：學生版保留同樣的空間，只是不顯示（等同作答留白）
  const editionHide = edition === 'student' ? ' invisible' : '';

  const shortAnswerEditor = editingShort ? (
    <input
      type="text"
      autoFocus
      value={shortAnswer}
      onChange={(e) => updateAttributes({ shortAnswer: e.target.value })}
      onBlur={() => setEditingShort(false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Escape') setEditingShort(false);
      }}
      placeholder="簡答，如：(A)"
      className="min-w-[160px] max-w-md flex-1 border-b border-[#12766e] bg-white px-1 focus:outline-none"
    />
  ) : (
    <button
      {...(shortAnswer ? { 'data-lp-content': '' } : { 'data-lp-chrome': '' })}
      type="button"
      onClick={() => setEditingShort(true)}
      title="點擊編輯簡答（支援 $LaTeX$ 公式）"
      className="text-left cursor-text hover:bg-slate-50"
    >
      {shortAnswer ? (
        <span dangerouslySetInnerHTML={{ __html: renderInlineMathText(shortAnswer) }} />
      ) : (
        <span className="text-slate-400">（點擊輸入簡答）</span>
      )}
    </button>
  );

  // 預設只給簡答；詳解需教師自行開啟
  if (!showDetail) {
    ensureExamCss();
    return (
      <NodeViewWrapper
        className={`lp-hover-scope relative my-0.5${editionHide}`}
        data-solution-mode="short"
        aria-hidden={edition === 'student' ? 'true' : undefined}
      >
        <FloatTools className="-top-6">
          <button
            type="button"
            onClick={() => updateAttributes({ showDetail: true })}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
          >
            <Eye className="h-3 w-3" /> 顯示詳解
          </button>
          <button type="button" onClick={deleteNode} className="p-0.5 text-rose-500 cursor-pointer" title="刪除答案">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </FloatTools>
        <div className="flex items-baseline gap-1 text-[0.92em] text-[#12766e]" contentEditable={false}>
          <span className="shrink-0 font-bold">答：</span>
          {shortAnswerEditor}
        </div>
        <div className="hidden" aria-hidden="true">
          <NodeViewContent />
        </div>
      </NodeViewWrapper>
    );
  }

  const wrapperClass =
    st === 'buxiban'
      ? 'my-2.5 border-2 border-dotted border-slate-700 bg-white p-3'
      : st === 'magazine'
        ? 'my-2.5 border-l border-stone-400 pl-3.5 py-1 bg-transparent'
        : st === 'notebook'
          ? 'my-2.5 border-2 border-dashed border-sky-700 bg-sky-50/40 p-3'
          : st === 'textbook'
            ? 'my-2.5 border-l-4 border-l-cyan-700 bg-cyan-50/50 p-3'
            : 'my-2 border-l border-slate-500 pl-3 py-1 bg-transparent';

  const badgeClass =
    st === 'buxiban'
      ? 'font-mono font-bold text-slate-900'
      : st === 'magazine'
        ? 'font-serif text-xs font-bold tracking-wider text-stone-700'
        : st === 'notebook'
          ? 'border border-slate-800 bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-slate-900'
          : st === 'textbook'
            ? 'bg-cyan-800 px-2 py-0.5 text-xs font-bold text-white'
            : 'font-serif text-xs font-bold text-slate-900';

  return (
    <NodeViewWrapper className={`${wrapperClass}${editionHide}`} aria-hidden={edition === 'student' ? 'true' : undefined}>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs" contentEditable={false}>
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <span className={`inline-flex shrink-0 items-center gap-1 ${badgeClass}`}>
            <Eye className="h-3 w-3 print:hidden" /> {st === 'buxiban' ? '[解]' : '詳解（僅教師版）'}
          </span>
          {editingShort ? (
            <input
              type="text"
              autoFocus
              value={shortAnswer}
              onChange={(e) => updateAttributes({ shortAnswer: e.target.value })}
              onBlur={() => setEditingShort(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') {
                  setEditingShort(false);
                }
              }}
              placeholder="簡答（供獨立答案表彙整，如：(A) 或 $21.5\ \text{cm}$）"
              className="min-w-[200px] flex-1 max-w-md border border-indigo-600 bg-white px-2 py-0.5 text-xs focus:outline-none print:hidden"
            />
          ) : (
            <button
              {...(shortAnswer ? { 'data-lp-content': '' } : { 'data-lp-chrome': '' })}
              type="button"
              onClick={() => setEditingShort(true)}
              title="點擊編輯簡答（支援 $LaTeX$ 公式）"
              className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-0.5 text-left text-xs text-slate-800 hover:border-indigo-700 cursor-text"
            >
              {shortAnswer ? (
                <span
                  className="leading-snug"
                  dangerouslySetInnerHTML={{ __html: renderInlineMathText(shortAnswer) }}
                />
              ) : (
                <span data-lp-chrome="" className="text-slate-400">簡答（點擊輸入，如：(A)）</span>
              )}
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1 print:hidden">
          <button
            type="button"
            onClick={() => updateAttributes({ showDetail: false })}
            className="inline-flex items-center gap-1 border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:border-slate-400 cursor-pointer"
            title="教師版只顯示簡答"
          >
            <EyeOff className="h-3 w-3" /> 只留簡答
          </button>
          <button type="button" onClick={deleteNode} className="text-rose-500 cursor-pointer">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <NodeViewContent className="prose prose-sm max-w-none text-slate-900" />
    </NodeViewWrapper>
  );
}

export const SolutionExtension = Node.create({
  name: 'solution',
  group: 'block',
  content: 'block+',
  addAttributes() {
    return {
      teacherOnly: { default: true },
      shortAnswer: { default: '' },
      /** false：教師版只顯示簡答（新建考題預設）；舊資料沒有此欄位時維持顯示詳解 */
      showDetail: {
        default: true,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-show-detail') !== 'false',
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs.showDetail === false ? { 'data-show-detail': 'false' } : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="solution"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'solution' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(SolutionView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 7. Example / Exercise / QuestionGroup
function QuestionBlockView({
  node,
  updateAttributes,
  deleteNode,
  editor,
  getPos,
}: NodeViewProps) {
  const { styleTheme, examMode, onSendToBoard, onSaveToBank, onOpenQuestionPicker } =
    useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  const isExample = node.type.name === 'example';
  const isGroup = node.type.name === 'questionGroup';
  const points = node.attrs.points as number | undefined;
  const title = (node.attrs.title as string) ?? '';
  const blockId = (node.attrs.id as string) ?? '';

  const label = isExample ? '例題' : isGroup ? '題組' : '練習／試題';
  const deleteLabel = isExample ? '刪除例題' : isGroup ? '刪除題組' : '刪除此題';

  let hasSolution = false;
  node.forEach((child) => {
    if (child.type.name === 'solution') hasSolution = true;
  });

  const handleDuplicate = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    const json = node.toJSON();
    json.attrs = { ...json.attrs, id: genId(node.type.name) };
    insertBlockAfterTopLevel(editor, getPos, json);
  };

  const handleAddSolution = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    const endInside = pos + node.nodeSize - 1;
    editor
      .chain()
      .focus()
      .insertContentAt(endInside, {
        type: 'solution',
        attrs: { teacherOnly: true, shortAnswer: '', showDetail: !examMode },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '（請輸入教師詳解）' }] }],
      })
      .run();
  };

  const handleInsertAfterBlank = (kind: 'example' | 'exercise') => {
    const nextNode = kind === 'example' ? createBlankExampleNode() : createBlankExerciseNode();
    insertBlockAfterTopLevel(editor, getPos, nextNode);
  };

  const handleOpenPickerAfter = (defaultAs: 'example' | 'exercise') => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    const span = typeof pos === 'number' ? findTopLevelSpan(editor, pos) : null;
    onOpenQuestionPicker?.({
      afterBlockId: blockId || undefined,
      afterPos: span ? span.to : undefined,
      defaultAs,
    });
  };

  if (examMode && !isExample && !isGroup) {
    let isChoice = false;
    node.forEach((child) => {
      if (child.type.name === 'choices') isChoice = true;
    });
    const toolBtn = 'inline-flex items-center gap-0.5 px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer';
    return (
      <ExamQuestionShell
        theme={st}
        isChoice={isChoice}
        tools={
          <>
            <label className="flex items-center gap-1 px-1">
              配分
              <input
                type="number"
                min={0}
                value={points ?? ''}
                onChange={(e) => updateAttributes({ points: e.target.value ? Number(e.target.value) : undefined })}
                className="w-10 border border-slate-300 px-1 text-[11px]"
              />
            </label>
            <button type="button" onClick={() => moveTopLevelNode(editor, getPos, -1)} className={toolBtn} title="上移">
              <ArrowUp className="h-3 w-3" />
            </button>
            <button type="button" onClick={() => moveTopLevelNode(editor, getPos, 1)} className={toolBtn} title="下移">
              <ArrowDown className="h-3 w-3" />
            </button>
            {!hasSolution && (
              <button type="button" onClick={handleAddSolution} className={toolBtn} title="新增答案">
                <Plus className="h-3 w-3" /> 答案
              </button>
            )}
            {onSendToBoard && (
              <button type="button" onClick={() => onSendToBoard(node.toJSON(), label)} className={toolBtn} title="送到白板">
                <Presentation className="h-3 w-3" />
              </button>
            )}
            {onSaveToBank && (
              <button type="button" onClick={() => onSaveToBank(node.toJSON())} className={toolBtn} title="收入個人題庫">
                <BookmarkPlus className="h-3 w-3" />
              </button>
            )}
            <button type="button" onClick={handleDuplicate} className={toolBtn} title="複製此題">
              <Copy className="h-3 w-3" />
            </button>
            <button type="button" onClick={() => handleInsertAfterBlank('exercise')} className={toolBtn} title="在下方新增空白題">
              <Plus className="h-3 w-3" /> 新題
            </button>
            {onOpenQuestionPicker && (
              <button type="button" onClick={() => handleOpenPickerAfter('exercise')} className={toolBtn} title="從題庫插入">
                <BookPlus className="h-3 w-3" /> 題庫
              </button>
            )}
            <button type="button" onClick={deleteNode} className="p-0.5 text-rose-500 cursor-pointer" title="刪除此題">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        }
      />
    );
  }

  const containerClass =
    st === 'buxiban'
      ? isExample
        ? 'my-4 border-l-[6px] border-l-slate-400 pl-4 py-1.5 bg-white'
        : 'my-3 border border-slate-400 p-3.5 bg-white'
      : st === 'magazine'
        ? 'my-4 border-b border-stone-300 pb-3 pt-1 bg-transparent'
        : st === 'notebook'
          ? isExample
            ? 'my-4 border-2 border-slate-800 bg-[#fffdf7] p-4 shadow-[3px_3px_0px_#1e293b]'
            : 'my-3 border-2 border-slate-700 bg-white p-3.5'
          : st === 'textbook'
            ? isExample
              ? 'my-4 overflow-hidden border border-cyan-800 bg-white'
              : 'my-3 border border-slate-300 bg-white p-3.5'
            : 'my-3 py-1.5 bg-transparent';

  const badgeClass =
    st === 'buxiban'
      ? 'border-2 border-slate-900 bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-900 shadow-[1px_1px_0px_#0f172a]'
      : st === 'magazine'
        ? 'inline-flex items-center justify-center border border-stone-800 px-2.5 py-0.5 font-serif text-xs font-bold text-stone-900'
        : st === 'notebook'
          ? 'border-2 border-slate-800 bg-sky-100 px-3 py-0.5 text-xs font-extrabold text-slate-900'
          : st === 'textbook'
            ? 'bg-cyan-900 px-3 py-1 text-xs font-bold text-white'
            : 'font-serif text-sm font-bold text-slate-950';

  const headerBarClass =
    st === 'textbook' && isExample
      ? 'mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-cyan-200 bg-cyan-50/80 pr-3'
      : 'mb-2 flex flex-wrap items-center justify-between gap-2';

  const bodyPaddingClass = st === 'textbook' && isExample ? 'px-4 pb-3.5' : '';

  return (
    <NodeViewWrapper className={`transition-colors ${containerClass}`}>
      <div className={`${headerBarClass} flex-wrap`} contentEditable={false}>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className={`${badgeClass} shrink-0`}>{st === 'academic' ? `${label}.` : label}</span>
          {(isExample || isGroup) && (
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder={isGroup ? '題組標題（如：閱讀測驗）' : '題目標題（選填）'}
              className="min-w-[120px] flex-1 w-full border border-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-900 hover:border-slate-300 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          )}
          {!isExample && !isGroup && (
            <label className="flex items-center gap-1 text-xs text-slate-600">
              配分
              <input
                type="number"
                min={0}
                value={points ?? ''}
                onChange={(e) =>
                  updateAttributes({ points: e.target.value ? Number(e.target.value) : undefined })
                }
                placeholder="-"
                className="w-12 border border-slate-300 px-1.5 py-0.5 text-xs text-slate-800"
              />
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 text-slate-600 print:hidden">
          <button
            type="button"
            onClick={() => moveTopLevelNode(editor, getPos, -1)}
            className="inline-flex items-center gap-0.5 border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] hover:border-slate-400 hover:bg-slate-50 cursor-pointer"
            title="上移區塊"
          >
            <ArrowUp className="h-3 w-3" />
            上移
          </button>
          <button
            type="button"
            onClick={() => moveTopLevelNode(editor, getPos, 1)}
            className="inline-flex items-center gap-0.5 border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] hover:border-slate-400 hover:bg-slate-50 cursor-pointer"
            title="下移區塊"
          >
            <ArrowDown className="h-3 w-3" />
            下移
          </button>
          {!hasSolution && !isGroup && (
            <button
              type="button"
              onClick={handleAddSolution}
              className="inline-flex items-center gap-0.5 border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800 hover:bg-amber-100 cursor-pointer"
              title="新增教師詳解"
            >
              <Plus className="h-3 w-3" />
              補詳解
            </button>
          )}
          {onSendToBoard && (
            <button
              type="button"
              onClick={() => onSendToBoard(node.toJSON(), title || label)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
              title="送到白板"
            >
              <Presentation className="h-3 w-3" />
              送白板
            </button>
          )}
          {onSaveToBank && (
            <button
              type="button"
              onClick={() => onSaveToBank(node.toJSON())}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
              title="收入個人題庫"
            >
              <BookmarkPlus className="h-3 w-3" />
              存題庫
            </button>
          )}
          <button
            type="button"
            onClick={handleDuplicate}
            className="inline-flex items-center gap-0.5 border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] hover:border-slate-400 hover:bg-slate-50 cursor-pointer"
            title="複製區塊"
          >
            <Copy className="h-3 w-3" />
            複製
          </button>
          <button
            type="button"
            onClick={deleteNode}
            className="inline-flex items-center gap-0.5 border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
            title={deleteLabel}
          >
            <Trash2 className="h-3 w-3" />
            {deleteLabel}
          </button>
        </div>
      </div>

      <NodeViewContent className={`space-y-1 text-slate-900 ${bodyPaddingClass}`} />

      {!isGroup && (
        <div
          className={`mt-2.5 flex flex-wrap items-center justify-end gap-2 border-t border-dashed border-slate-200 pt-1.5 text-[11px] text-slate-600 print:hidden ${
            st === 'textbook' && isExample ? 'px-4 pb-2' : ''
          }`}
          contentEditable={false}
        >
          <button
            type="button"
            onClick={() => handleInsertAfterBlank(isExample ? 'example' : 'exercise')}
            className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-0.5 font-medium hover:border-slate-900 hover:text-slate-950 cursor-pointer"
          >
            <Plus className="h-3 w-3" />
            {isExample ? '在下方新增例題' : '新增空白練習題'}
          </button>
          {onOpenQuestionPicker && (
            <button
              type="button"
              onClick={() => handleOpenPickerAfter(isExample ? 'example' : 'exercise')}
              className="inline-flex items-center gap-1 border border-indigo-400 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
            >
              <BookPlus className="h-3 w-3" />
              {isExample ? '從題庫挑例題插入下方' : '插入自選題（右側題庫）'}
            </button>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const ExampleExtension = Node.create({
  name: 'example',
  group: 'block',
  content: 'block+',
  addAttributes() {
    return {
      id: { default: () => genId('ex') },
      title: { default: '' },
      sourceRef: { default: undefined },
      qtype: { default: undefined },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="example"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'example' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(QuestionBlockView, INTERACTIVE_VIEW_OPTIONS);
  },
});

export const ExerciseExtension = Node.create({
  name: 'exercise',
  group: 'block',
  content: 'block+',
  addAttributes() {
    return {
      id: { default: () => genId('q') },
      points: { default: undefined },
      difficulty: { default: undefined },
      tags: { default: [] },
      sourceRef: { default: undefined },
      qtype: { default: undefined },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="exercise"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'exercise' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(QuestionBlockView, INTERACTIVE_VIEW_OPTIONS);
  },
});

export const QuestionGroupExtension = Node.create({
  name: 'questionGroup',
  group: 'block',
  content: 'block+',
  addAttributes() {
    return {
      id: { default: () => genId('qg') },
      title: { default: '' },
      keepTogether: { default: true },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="question-group"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'question-group' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(QuestionBlockView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 8. Callout (觀念框 / 重點框 / 古文對照 — 黑白印刷高對比)
const CALLOUT_LABELS: Record<string, { label: string; style: string }> = {
  concept: { label: '觀念框', style: 'border-slate-900 border-l-4 bg-white' },
  keypoint: { label: '重點整理', style: 'border-slate-800 border-l-4 bg-white' },
  formula: { label: '核心公式', style: 'border-slate-900 border-2 bg-white' },
  warning: { label: '注意事項', style: 'border-slate-900 border-dashed border-l-4 bg-white' },
  'classical-note': { label: '原文與注釋對照', style: 'border-slate-900 border-double border-l-4 bg-white' },
};

function CalloutView({ node, updateAttributes, deleteNode, editor, getPos }: NodeViewProps) {
  const { styleTheme, onOpenQuestionPicker } = useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  const variant = (node.attrs.variant as string) ?? 'concept';
  const title = (node.attrs.title as string) ?? '';
  const meta = CALLOUT_LABELS[variant] ?? CALLOUT_LABELS.concept;
  const rawCalloutText = node.textBetween(0, node.content.size, '\n');
  const isMermaid = looksLikeMermaidFlowchart(rawCalloutText);
  const mermaidSvg = isMermaid ? mermaidToSvg(rawCalloutText) : '';
  const renderCalloutBody = (cls: string) =>
    isMermaid ? (
      <>
        <div
          className="my-2 overflow-x-auto border border-slate-200 bg-white p-2 [&_svg]:mx-auto [&_svg]:max-h-80 [&_svg]:w-auto"
          contentEditable={false}
          dangerouslySetInnerHTML={{ __html: mermaidSvg }}
        />
        <NodeViewContent className="hidden" aria-hidden="true" />
      </>
    ) : (
      <NodeViewContent className={cls} />
    );

  const extraBorder =
    variant === 'warning'
      ? 'border-dashed'
      : variant === 'classical-note'
        ? 'border-double'
        : '';

  const appendInsideCallout = (innerNode: Record<string, unknown>) => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    const endInside = pos + node.nodeSize - 1;
    editor.chain().focus().insertContentAt(endInside, innerNode).run();
  };

  const handleOpenPickerForExample = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    const span = typeof pos === 'number' ? findTopLevelSpan(editor, pos) : null;
    onOpenQuestionPicker?.({
      afterPos: span ? span.to : undefined,
      defaultAs: 'example',
    });
  };

  const controls = (
    <div className="flex flex-wrap items-center gap-1 print:hidden">
      <button
        type="button"
        onClick={() =>
          appendInsideCallout({
            type: 'paragraph',
            content: [{ type: 'text', text: '補充說明：' }],
          })
        }
        className="inline-flex items-center gap-0.5 border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:border-slate-900 cursor-pointer"
        title="在此觀念框內新增一段可編輯文字"
      >
        <ListPlus className="h-3 w-3" />
        加段落
      </button>
      <button
        type="button"
        onClick={() =>
          appendInsideCallout({
            type: 'mathBlock',
            attrs: { latex: '', numbered: false },
          })
        }
        className="inline-flex items-center gap-0.5 border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:border-slate-900 cursor-pointer"
        title="在此觀念框內插入置中公式"
      >
        <Sigma className="h-3 w-3" />
        加公式
      </button>
      <button
        type="button"
        onClick={() => moveTopLevelNode(editor, getPos, -1)}
        className="border border-slate-300 bg-white px-1 py-0.5 text-[11px] text-slate-600 hover:border-slate-900 cursor-pointer"
        title="上移觀念框"
      >
        <ArrowUp className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() => moveTopLevelNode(editor, getPos, 1)}
        className="border border-slate-300 bg-white px-1 py-0.5 text-[11px] text-slate-600 hover:border-slate-900 cursor-pointer"
        title="下移觀念框"
      >
        <ArrowDown className="h-3 w-3" />
      </button>
      <select
        value={variant}
        onChange={(e) => updateAttributes({ variant: e.target.value })}
        className="border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-700"
        title="切換框線類型"
      >
        <option value="concept">觀念框</option>
        <option value="keypoint">重點整理</option>
        <option value="formula">核心公式</option>
        <option value="warning">注意事項</option>
        <option value="classical-note">古文對照框</option>
      </select>
      <button
        type="button"
        onClick={deleteNode}
        className="inline-flex items-center gap-0.5 border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700 hover:bg-rose-600 hover:text-white cursor-pointer"
        title="刪除此觀念框"
      >
        <Trash2 className="h-3 w-3" />
        刪除
      </button>
    </div>
  );

  const quickExampleFooter = (
    <div
      className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-slate-300/80 pt-1.5 text-[11px] text-slate-500 print:hidden"
      contentEditable={false}
    >
      <span>直接點擊上方內文即可自由改寫觀念文字、表格或公式</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => insertBlockAfterTopLevel(editor, getPos, createBlankExampleNode())}
          className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:border-slate-900 hover:text-slate-950 cursor-pointer"
        >
          <Plus className="h-3 w-3" /> 在下方新增空白例題
        </button>
        {onOpenQuestionPicker && (
          <button
            type="button"
            onClick={handleOpenPickerForExample}
            className="inline-flex items-center gap-1 border border-indigo-400 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
          >
            <BookPlus className="h-3 w-3" /> 從題庫挑例題插入下方
          </button>
        )}
      </div>
    </div>
  );

  if (st === 'magazine') {
    return (
      <NodeViewWrapper className="my-5 border-y-4 border-double border-stone-700 py-4 px-2">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2" contentEditable={false}>
          <div className="flex items-center gap-2">
            <span className="font-serif text-3xl leading-none text-stone-800 select-none">“</span>
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder={`${meta.label}標題（選填）`}
              className="bg-transparent font-serif text-sm font-bold tracking-wide text-stone-900 focus:outline-none"
            />
          </div>
          {controls}
        </div>
        {renderCalloutBody('space-y-1 pl-6 font-serif text-sm text-stone-900')}
        {quickExampleFooter}
      </NodeViewWrapper>
    );
  }

  if (st === 'notebook') {
    return (
      <NodeViewWrapper
        className="relative my-4 border-2 border-slate-800 bg-[#fffef5] p-4 shadow-[3px_3px_0px_#1e293b] [background-image:linear-gradient(transparent_27px,#e2e8f0_28px)] [background-size:100%_28px]"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2" contentEditable={false}>
          <div className="flex items-center gap-2">
            <span className="border-2 border-slate-800 bg-teal-500 px-3 py-0.5 text-xs font-extrabold text-white">
              {meta.label}
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder={`${meta.label}標題（選填）`}
              className="bg-transparent text-sm font-extrabold text-slate-900 focus:outline-none"
            />
          </div>
          {controls}
        </div>
        {renderCalloutBody('space-y-1 text-sm leading-7 text-slate-900')}
        {quickExampleFooter}
      </NodeViewWrapper>
    );
  }

  if (st === 'textbook') {
    return (
      <NodeViewWrapper className="my-4 overflow-hidden border border-cyan-800 bg-white">
        <div
          className="flex flex-wrap items-center justify-between gap-2 bg-cyan-800 px-3.5 py-1.5 text-white"
          contentEditable={false}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="bg-white/20 px-1.5 py-0.5 text-[11px] font-bold">
              {meta.label}
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder={`${meta.label}標題（選填）`}
              className="min-w-0 flex-1 bg-transparent text-sm font-bold text-white placeholder:text-cyan-200 focus:outline-none"
            />
          </div>
          {controls}
        </div>
        <div className="bg-cyan-50/30 p-3.5">
          {renderCalloutBody('space-y-1 text-sm text-slate-900')}
          {quickExampleFooter}
        </div>
      </NodeViewWrapper>
    );
  }

  if (st === 'academic') {
    return (
      <NodeViewWrapper className="my-4 border-l-2 border-slate-800 py-1 pl-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2" contentEditable={false}>
          <div className="flex items-center gap-1 font-serif">
            <span className="text-sm font-bold text-slate-950">【{meta.label}】</span>
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder={`${meta.label}標題（選填）`}
              className="bg-transparent font-serif text-sm font-bold text-slate-950 focus:outline-none"
            />
          </div>
          {controls}
        </div>
        {renderCalloutBody('space-y-1 font-serif text-sm text-slate-900')}
        {quickExampleFooter}
      </NodeViewWrapper>
    );
  }

  // Default: 'buxiban' (四角 L 型括號框＋浮動標籤)
  return (
    <NodeViewWrapper className={`relative my-5 border border-slate-300 bg-white p-4 pt-5 ${extraBorder}`}>
      {/* 4 L-shaped corner brackets */}
      <span className="pointer-events-none absolute -top-0.5 -left-0.5 h-3.5 w-3.5 border-t-[3px] border-l-[3px] border-slate-900" />
      <span className="pointer-events-none absolute -top-0.5 -right-0.5 h-3.5 w-3.5 border-t-[3px] border-r-[3px] border-slate-900" />
      <span className="pointer-events-none absolute -bottom-0.5 -left-0.5 h-3.5 w-3.5 border-b-[3px] border-l-[3px] border-slate-900" />
      <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 border-b-[3px] border-r-[3px] border-slate-900" />

      <div
        className="mb-2 flex flex-wrap items-center justify-between gap-2"
        contentEditable={false}
      >
        <div className="flex items-center gap-2">
          <span className="-mt-8 inline-block border-2 border-slate-900 bg-white px-2.5 py-0.5 text-xs font-extrabold text-slate-950">
            {meta.label}
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            placeholder={`${meta.label}標題（選填）`}
            className="bg-transparent text-sm font-bold text-slate-900 focus:outline-none"
          />
        </div>
        {controls}
      </div>
      {renderCalloutBody('space-y-1 text-sm text-slate-900')}
      {quickExampleFooter}
    </NodeViewWrapper>
  );
}

export const CalloutExtension = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  addAttributes() {
    return {
      variant: { default: 'concept' },
      title: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 9. Figure (圖 / 3D 線稿)
const FIGURE_WIDTH_PRESETS = [25, 40, 60, 80, 100];

/** 可拖曳右下角或點選預設寬度調整大小的圖片（寬度以版面百分比存於 imageWidth） */
function ResizableFigureImage({
  src,
  alt,
  imageWidth,
  onResize,
}: {
  src: string;
  alt: string;
  imageWidth: number;
  onResize: (width: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const shown = dragWidth ?? imageWidth;

  const currentPercent = () => {
    const box = boxRef.current?.clientWidth ?? 0;
    const img = imgRef.current?.offsetWidth ?? 0;
    return box > 0 ? Math.round((img / box) * 100) : 50;
  };
  const clamp = (v: number) => Math.min(100, Math.max(10, Math.round(v)));

  const startDrag = (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const box = boxRef.current?.clientWidth ?? 0;
    if (box <= 0) return;
    const startX = e.clientX;
    const startPercent = imageWidth > 0 ? imageWidth : currentPercent();
    let latest = startPercent;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      // 圖片置中：拖動右緣時左右同時伸縮，位移乘 2 才跟手
      latest = clamp(startPercent + ((ev.clientX - startX) * 2 * 100) / box);
      setDragWidth(latest);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      setDragWidth(null);
      if (latest !== imageWidth) onResize(latest);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };

  const step = (delta: number) => onResize(clamp((imageWidth > 0 ? imageWidth : currentPercent()) + delta));

  return (
    <div ref={boxRef} className="group/fig relative w-full" data-figure-resizable="">
      <div className="relative mx-auto" style={shown > 0 ? { width: `${Math.min(100, shown)}%` } : { width: 'fit-content' }}>
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          draggable={false}
          className={shown > 0 ? 'mx-auto block h-auto w-full' : 'mx-auto block max-h-64'}
        />
        <span
          role="slider"
          aria-label="拖曳調整圖片大小"
          aria-valuenow={shown}
          aria-valuemin={10}
          aria-valuemax={100}
          title="拖曳調整圖片大小"
          onPointerDown={startDrag}
          className="absolute -bottom-1 -right-1 hidden h-3 w-3 cursor-nwse-resize border border-white bg-[#12766e] group-hover/fig:block print:hidden"
          data-figure-resize-handle=""
        />
        {dragWidth !== null && (
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-slate-900/80 px-1.5 py-0.5 text-[11px] font-bold text-white print:hidden">
            {dragWidth}%
          </span>
        )}
      </div>
      <div
        className="absolute left-0 top-0 hidden items-center border border-slate-300 bg-white text-[11px] text-slate-600 group-hover/fig:flex print:hidden"
        data-figure-size-bar=""
      >
        <button type="button" onClick={() => step(-5)} className="px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer" title="縮小">
          −
        </button>
        {FIGURE_WIDTH_PRESETS.map((w) => (
          <button
            key={w}
            type="button"
            onClick={() => onResize(w)}
            data-figure-width={w}
            className={`border-l border-slate-200 px-1.5 py-0.5 cursor-pointer ${
              imageWidth === w ? 'bg-[#12766e] font-bold text-white' : 'hover:bg-slate-100'
            }`}
          >
            {w}%
          </button>
        ))}
        <button
          type="button"
          onClick={() => step(5)}
          className="border-l border-slate-200 px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
          title="放大"
        >
          ＋
        </button>
      </div>
    </div>
  );
}

function FigureView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const kind = (node.attrs.kind as string) ?? 'svg';
  const caption = (node.attrs.caption as string) ?? '';
  const mermaidCode = (node.attrs.mermaidCode as string) ?? '';
  // 流程圖保留原始碼，每次依最新排版（橫式 SOP）重新繪製
  const svgMarkup = mermaidCode
    ? mermaidToSvg(mermaidCode)
    : scopeSvgIds((node.attrs.svgMarkup as string) ?? '');
  const imageDataUrl = (node.attrs.imageDataUrl as string) ?? '';
  const widthPercent = Number(node.attrs.widthPercent ?? 60);
  /** 圖片固定寬度（版面百分比，0＝依原尺寸，最高 16rem） */
  const imageWidth = Number(node.attrs.imageWidth ?? 0);

  return (
    <NodeViewWrapper
      className={
        imageWidth > 0
          ? 'group relative my-2 bg-white text-center'
          : 'my-3 border border-slate-300 bg-white p-3 text-center'
      }
      contentEditable={false}
    >
      <div
        className={
          imageWidth > 0
            ? 'absolute right-0 top-0 hidden text-xs group-hover:block print:hidden'
            : 'mb-2 flex items-center justify-between text-xs text-slate-400 print:hidden'
        }
      >
        {imageWidth > 0 ? null : <span>圖表（{kind}）</span>}
        <button type="button" onClick={deleteNode} className="text-rose-500 cursor-pointer">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {svgMarkup ? (
        <div
          className={`mx-auto flex justify-center [&>svg]:h-auto [&>svg]:w-full ${mermaidCode ? '' : 'max-w-md'}`}
          style={mermaidCode ? { width: `${Math.min(100, Math.max(30, widthPercent))}%` } : undefined}
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : imageDataUrl ? (
        <ResizableFigureImage
          src={imageDataUrl}
          alt={caption || 'figure'}
          imageWidth={imageWidth}
          onResize={(w) => updateAttributes({ imageWidth: w })}
        />
      ) : (
        <div className="flex h-24 items-center justify-center border border-dashed border-slate-300 text-xs text-slate-400">
          可從「3D 立體模組」一鍵插入線稿，或貼上圖片
        </div>
      )}
      {(imageWidth === 0 || caption) && (
        <MathEditableText
          value={caption}
          onChange={(val) => updateAttributes({ caption: val })}
          placeholder="輸入圖說（選填）"
          align="center"
          className="mt-2 inline-flex w-full justify-center text-xs text-slate-600"
          inputClassName="mt-2 w-full text-center text-xs text-slate-600 focus:bg-slate-50 focus:outline-none"
        />
      )}
    </NodeViewWrapper>
  );
}

export const FigureExtension = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      id: { default: () => genId('fig') },
      kind: { default: 'svg' },
      caption: { default: '' },
      svgMarkup: { default: '' },
      /** Mermaid 原始碼（有值時以此重新繪製 SVG） */
      mermaidCode: { default: '' },
      imageDataUrl: { default: '' },
      widthPercent: { default: 60 },
      imageWidth: { default: 0 },
    };
  },
  parseHTML() {
    return [{ tag: 'figure[data-type="figure"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { 'data-type': 'figure' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FigureView, INTERACTIVE_VIEW_OPTIONS);
  },
});

// 10. PageBreak
function PageBreakView({ deleteNode }: NodeViewProps) {
  return (
    <NodeViewWrapper
      className="my-4 flex items-center gap-2 text-xs text-slate-400 select-none"
      data-lp-chrome=""
      contentEditable={false}
    >
      <div className="flex-1 border-t-2 border-dashed border-slate-300" />
      <span className="bg-slate-100 px-2 py-0.5 font-medium">強制換頁</span>
      <button type="button" onClick={deleteNode} className="text-rose-400 hover:text-rose-600 cursor-pointer">
        ×
      </button>
      <div className="flex-1 border-t-2 border-dashed border-slate-300" />
    </NodeViewWrapper>
  );
}

export const PageBreakExtension = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  parseHTML() {
    return [{ tag: 'hr[data-type="page-break"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['hr', mergeAttributes(HTMLAttributes, { 'data-type': 'page-break' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(PageBreakView, INTERACTIVE_VIEW_OPTIONS);
  },
});
