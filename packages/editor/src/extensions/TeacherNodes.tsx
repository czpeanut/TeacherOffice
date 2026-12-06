import { useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import {
  BookmarkPlus,
  Copy,
  Eye,
  EyeOff,
  Plus,
  Presentation,
  Trash2,
} from 'lucide-react';
import { useEditorContext } from '../EditorContext.js';
import { resolveStyleTheme } from '../themePresets.js';

function genId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

// 1. ExamHeader
function ExamHeaderView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const schoolName = (node.attrs.schoolName as string) ?? '';
  const examTitle = (node.attrs.examTitle as string) ?? '';
  const subjectLabel = (node.attrs.subjectLabel as string) ?? '';
  const showStudentFields = Boolean(node.attrs.showStudentFields);
  const showScoreBox = Boolean(node.attrs.showScoreBox);
  const bindingLine = Boolean(node.attrs.bindingLine);

  return (
    <NodeViewWrapper
      className="my-3 rounded-xl border-2 border-slate-800 bg-white p-4 text-slate-900"
      contentEditable={false}
    >
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>考卷標頭</span>
        <div className="flex items-center gap-2">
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
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={bindingLine}
              onChange={(e) => updateAttributes({ bindingLine: e.target.checked })}
            />
            裝訂線
          </label>
          <button
            type="button"
            onClick={deleteNode}
            className="rounded p-1 text-rose-500 hover:bg-rose-50 cursor-pointer"
            title="刪除標頭"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 space-y-1.5 text-center">
          <input
            type="text"
            value={schoolName}
            onChange={(e) => updateAttributes({ schoolName: e.target.value })}
            placeholder="學校／補習班名稱（例：臺中市立臺中第一高級中等學校）"
            className="w-full text-center text-base font-bold text-slate-900 focus:bg-slate-50 focus:outline-none"
          />
          <div className="flex items-center justify-center gap-2">
            <input
              type="text"
              value={examTitle}
              onChange={(e) => updateAttributes({ examTitle: e.target.value })}
              placeholder="114學年度第1學期第一次段考"
              className="w-64 text-center text-sm font-semibold text-slate-800 focus:bg-slate-50 focus:outline-none"
            />
            <input
              type="text"
              value={subjectLabel}
              onChange={(e) => updateAttributes({ subjectLabel: e.target.value })}
              placeholder="科目（如：數學）"
              className="w-32 text-center text-sm font-semibold text-indigo-700 focus:bg-slate-50 focus:outline-none"
            />
          </div>
        </div>
        {showScoreBox && (
          <div className="flex h-16 w-20 flex-col items-center justify-between rounded border border-slate-800 p-1 text-xs">
            <span className="border-b border-slate-300 w-full text-center pb-0.5">總分</span>
            <span className="text-slate-300">／100</span>
          </div>
        )}
      </div>

      {showStudentFields && (
        <div className="mt-3 flex flex-wrap justify-between gap-4 border-t border-slate-300 pt-2 text-sm">
          <span>____ 年 ____ 班</span>
          <span>座號：________</span>
          <span>姓名：________________</span>
        </div>
      )}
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
    return ReactNodeViewRenderer(ExamHeaderView);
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
    return ReactNodeViewRenderer(TitleBarView);
  },
});

// 1c. SubtitleBar (講義副標列 — 5 種美編結構風格)
function SubtitleBarView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { styleTheme } = useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  const tag = (node.attrs.tag as string) ?? '壹';
  const title = (node.attrs.title as string) ?? '';
  const note = (node.attrs.note as string) ?? '';

  const deleteBtn = (
    <button
      type="button"
      onClick={deleteNode}
      className="rounded p-0.5 text-rose-500 hover:bg-rose-50 cursor-pointer print:hidden"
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
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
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
            className="w-12 shrink-0 rounded-full border-2 border-slate-800 bg-amber-200 px-1.5 py-0.5 text-center text-xs font-bold text-slate-900 focus:outline-none"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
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
            className="h-8 w-8 shrink-0 rounded-full bg-cyan-800 text-center text-xs font-bold text-white focus:outline-none"
          />
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={note}
              onChange={(e) => updateAttributes({ note: e.target.value })}
              placeholder="STEP / 重點提示"
              className="block w-full bg-transparent text-[10px] font-bold tracking-wider uppercase text-cyan-800 focus:outline-none"
            />
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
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
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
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
        <input
          type="text"
          value={title}
          onChange={(e) => updateAttributes({ title: e.target.value })}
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
    return ReactNodeViewRenderer(SubtitleBarView);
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
        className={`inline-flex items-center border-b-2 px-2 py-0.5 text-sm cursor-pointer ${
          edition === 'teacher'
            ? 'border-rose-400 bg-rose-50/60 font-semibold text-rose-700'
            : 'border-slate-700 bg-slate-100/70 text-transparent select-none min-w-[4rem]'
        }`}
        title="點擊編輯填空答案"
      >
        {index ? <span className="mr-1 text-xs text-slate-600 select-text">({index})</span> : null}
        {edition === 'teacher' ? answer : '　　　　'}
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
    return ReactNodeViewRenderer(ClozeView);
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
        className="cursor-pointer rounded px-0.5 hover:bg-amber-50"
      >
        {base}
        <rt className="text-[10px] text-slate-600">{bopomofo}</rt>
      </ruby>
      {editing && (
        <div
          className="absolute left-0 top-full z-40 mt-1 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
          contentEditable={false}
        >
          <input
            type="text"
            value={base}
            onChange={(e) => updateAttributes({ base: e.target.value })}
            placeholder="國字"
            className="w-16 rounded border border-slate-300 px-2 py-1 text-xs"
          />
          <input
            type="text"
            value={bopomofo}
            onChange={(e) => updateAttributes({ bopomofo: e.target.value })}
            placeholder="注音"
            className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded bg-indigo-600 px-2 py-1 text-xs text-white cursor-pointer"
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
    return ReactNodeViewRenderer(ZhuyinView);
  },
});

// 4. AnswerSpace (作答空間)
function AnswerSpaceView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { edition } = useEditorContext();
  const mode = (node.attrs.mode as string) ?? 'lines';
  const amount = Number(node.attrs.amount ?? 4);

  if (edition === 'teacher') {
    return (
      <NodeViewWrapper
        className="my-1 rounded border border-dashed border-slate-300 bg-slate-50 px-3 py-1 text-xs text-slate-400 flex items-center justify-between"
        contentEditable={false}
      >
        <span>作答空間已收合（{mode} × {amount}，學生版顯示）</span>
        <button type="button" onClick={deleteNode} className="text-rose-500 cursor-pointer">
          移除
        </button>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      className="my-2 rounded-lg border border-dashed border-slate-300 bg-white p-3"
      contentEditable={false}
    >
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>作答空間</span>
        <div className="flex items-center gap-2">
          <select
            value={mode}
            onChange={(e) => updateAttributes({ mode: e.target.value })}
            className="rounded border border-slate-200 px-1.5 py-0.5 text-xs text-slate-600"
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
            className="w-12 rounded border border-slate-200 px-1.5 py-0.5 text-xs text-slate-600"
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
    return ReactNodeViewRenderer(AnswerSpaceView);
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

  return (
    <NodeViewWrapper className="my-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2.5" contentEditable={false}>
      <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
        <span>選擇題選項</span>
        <div className="flex items-center gap-2">
          <select
            value={columns}
            onChange={(e) => updateAttributes({ columns: Number(e.target.value) })}
            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs"
          >
            <option value={1}>1 欄</option>
            <option value={2}>2 欄</option>
            <option value={4}>4 欄</option>
          </select>
          <button
            type="button"
            onClick={() =>
              updateAttributes({
                items: [...items, { id: genId('opt'), text: `選項 ${items.length + 1}`, isCorrect: false }],
              })
            }
            className="inline-flex items-center gap-0.5 rounded bg-white px-1.5 py-0.5 border border-slate-200 hover:bg-slate-100 cursor-pointer"
          >
            <Plus className="h-3 w-3" /> 選項
          </button>
          <button type="button" onClick={deleteNode} className="text-rose-500 cursor-pointer">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        className={`grid gap-2 ${
          columns === 4 ? 'grid-cols-2 sm:grid-cols-4' : columns === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {items.map((item, idx) => (
          <div
            key={item.id}
            className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm ${
              edition === 'teacher' && item.isCorrect
                ? 'border-emerald-400 bg-emerald-50/70'
                : 'border-slate-200 bg-white'
            }`}
          >
            <button
              type="button"
              onClick={() => updateItem(idx, { isCorrect: !item.isCorrect })}
              className={`font-semibold text-xs px-1 rounded cursor-pointer ${
                edition === 'teacher' && item.isCorrect ? 'text-emerald-700' : 'text-slate-600'
              }`}
              title="點擊設為正解"
            >
              {getLabel(idx)}
            </button>
            <input
              type="text"
              value={getChoiceText(item)}
              onChange={(e) => updateItem(idx, { text: e.target.value, content: undefined })}
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
          </div>
        ))}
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
    return ReactNodeViewRenderer(ChoicesView);
  },
});

// 6. Solution (教師詳解)
function SolutionView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { edition, styleTheme } = useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  const shortAnswer = (node.attrs.shortAnswer as string) ?? '';

  if (edition === 'student') {
    return (
      <NodeViewWrapper className="my-1 hidden" aria-hidden="true">
        <NodeViewContent />
      </NodeViewWrapper>
    );
  }

  const wrapperClass =
    st === 'buxiban'
      ? 'my-2.5 rounded-xl border-2 border-dotted border-slate-700 bg-white p-3'
      : st === 'magazine'
        ? 'my-2.5 border-l border-stone-400 pl-3.5 py-1 bg-transparent'
        : st === 'notebook'
          ? 'my-2.5 rounded-lg border-2 border-dashed border-sky-700 bg-sky-50/40 p-3'
          : st === 'textbook'
            ? 'my-2.5 rounded-r-md border-l-4 border-l-cyan-700 bg-cyan-50/50 p-3'
            : 'my-2 border-l border-slate-500 pl-3 py-1 bg-transparent';

  const badgeClass =
    st === 'buxiban'
      ? 'font-mono font-bold text-slate-900'
      : st === 'magazine'
        ? 'font-serif text-xs font-bold tracking-wider text-stone-700'
        : st === 'notebook'
          ? 'rounded-full border border-slate-800 bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-slate-900'
          : st === 'textbook'
            ? 'rounded bg-cyan-800 px-2 py-0.5 text-xs font-bold text-white'
            : 'font-serif text-xs font-bold text-slate-900';

  return (
    <NodeViewWrapper className={wrapperClass}>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs" contentEditable={false}>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1 ${badgeClass}`}>
            <Eye className="h-3 w-3 print:hidden" /> {st === 'buxiban' ? '[解]' : '詳解（僅教師版）'}
          </span>
          <input
            type="text"
            value={shortAnswer}
            onChange={(e) => updateAttributes({ shortAnswer: e.target.value })}
            placeholder="簡答（供獨立答案表彙整，如：(A)）"
            className="w-52 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs focus:outline-none print:hidden"
          />
        </div>
        <button type="button" onClick={deleteNode} className="text-rose-500 cursor-pointer print:hidden">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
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
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="solution"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'solution' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(SolutionView);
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
  const { edition, styleTheme, onSendToBoard, onSaveToBank } = useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  const isExample = node.type.name === 'example';
  const isGroup = node.type.name === 'questionGroup';
  const points = node.attrs.points as number | undefined;
  const title = (node.attrs.title as string) ?? '';

  const label = isExample ? '例題' : isGroup ? '題組' : '練習／試題';

  const handleDuplicate = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    const json = node.toJSON();
    json.attrs = { ...json.attrs, id: genId(node.type.name) };
    editor.chain().focus().insertContentAt(pos + node.nodeSize, json).run();
  };

  const containerClass =
    st === 'buxiban'
      ? isExample
        ? 'my-4 border-l-[6px] border-l-slate-300 pl-4 py-1 bg-white'
        : 'my-3 border border-slate-400 p-3.5 bg-white'
      : st === 'magazine'
        ? 'my-4 border-b border-stone-300 pb-3 pt-1 bg-transparent'
        : st === 'notebook'
          ? isExample
            ? 'my-4 rounded-2xl border-2 border-slate-800 bg-[#fffdf7] p-4 shadow-[3px_3px_0px_#1e293b]'
            : 'my-3 rounded-xl border-2 border-slate-700 bg-white p-3.5'
          : st === 'textbook'
            ? isExample
              ? 'my-4 overflow-hidden rounded-lg border border-cyan-800 bg-white'
              : 'my-3 rounded-lg border border-slate-300 bg-white p-3.5'
            : 'my-3 py-1.5 bg-transparent';

  const badgeClass =
    st === 'buxiban'
      ? 'rounded border-2 border-slate-900 bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-900 shadow-[1px_1px_0px_#0f172a]'
      : st === 'magazine'
        ? 'inline-flex items-center justify-center rounded-full border border-stone-800 px-2.5 py-0.5 font-serif text-xs font-bold text-stone-900'
        : st === 'notebook'
          ? 'rounded-full border-2 border-slate-800 bg-sky-100 px-3 py-0.5 text-xs font-extrabold text-slate-900'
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
      <div className={headerBarClass} contentEditable={false}>
        <div className="flex items-center gap-2">
          <span className={badgeClass}>
            {st === 'academic' ? `${label}.` : label}
          </span>
          {(isExample || isGroup) && (
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder={isGroup ? '題組標題（如：閱讀測驗）' : '題目標題（選填）'}
              className="rounded border border-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-900 hover:border-slate-300 focus:border-slate-900 focus:bg-white focus:outline-none"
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
                className="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-xs text-slate-800"
              />
            </label>
          )}
        </div>

        <div className="flex items-center gap-1 text-slate-500 print:hidden">
          {edition === 'student' && (
            <span className="mr-1 inline-flex items-center gap-0.5 text-[11px] text-slate-400">
              <EyeOff className="h-3 w-3" /> 學生版
            </span>
          )}
          {onSendToBoard && (
            <button
              type="button"
              onClick={() => onSendToBoard(node.toJSON(), title || label)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
              title="送到白板"
            >
              <Presentation className="h-3.5 w-3.5" />
              送白板
            </button>
          )}
          {onSaveToBank && (
            <button
              type="button"
              onClick={() => onSaveToBank(node.toJSON())}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
              title="收入個人題庫"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              存題庫
            </button>
          )}
          <button
            type="button"
            onClick={handleDuplicate}
            className="rounded p-1 hover:bg-slate-100 cursor-pointer"
            title="複製區塊"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={deleteNode}
            className="rounded p-1 text-rose-500 hover:bg-rose-50 cursor-pointer"
            title="刪除區塊"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <NodeViewContent className={`space-y-1 text-slate-900 ${bodyPaddingClass}`} />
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
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="example"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'example' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(QuestionBlockView);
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
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="exercise"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'exercise' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(QuestionBlockView);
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
    return ReactNodeViewRenderer(QuestionBlockView);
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

function CalloutView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { styleTheme } = useEditorContext();
  const st = resolveStyleTheme(styleTheme);
  const variant = (node.attrs.variant as string) ?? 'concept';
  const title = (node.attrs.title as string) ?? '';
  const meta = CALLOUT_LABELS[variant] ?? CALLOUT_LABELS.concept;
  const extraBorder =
    variant === 'warning'
      ? 'border-dashed'
      : variant === 'classical-note'
        ? 'border-double'
        : '';

  const controls = (
    <div className="flex items-center gap-1.5 print:hidden">
      <select
        value={variant}
        onChange={(e) => updateAttributes({ variant: e.target.value })}
        className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-700"
        title="切換框線類型"
      >
        <option value="concept">觀念框</option>
        <option value="keypoint">重點整理</option>
        <option value="formula">核心公式</option>
        <option value="warning">注意事項</option>
        <option value="classical-note">古文對照框</option>
      </select>
      <button type="button" onClick={deleteNode} className="text-rose-500 cursor-pointer">
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  if (st === 'magazine') {
    return (
      <NodeViewWrapper className="my-5 border-y-4 border-double border-stone-700 py-4 px-2">
        <div className="mb-2 flex items-center justify-between gap-2" contentEditable={false}>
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
        <NodeViewContent className="space-y-1 pl-6 font-serif text-sm text-stone-900" />
      </NodeViewWrapper>
    );
  }

  if (st === 'notebook') {
    return (
      <NodeViewWrapper
        className="relative my-4 rounded-lg border-2 border-slate-800 bg-[#fffef5] p-4 shadow-[3px_3px_0px_#1e293b] [background-image:linear-gradient(transparent_27px,#e2e8f0_28px)] [background-size:100%_28px]"
      >
        <div className="mb-2 flex items-center justify-between gap-2" contentEditable={false}>
          <div className="flex items-center gap-2">
            <span className="rounded-r-full border-2 border-slate-800 bg-teal-500 px-3 py-0.5 text-xs font-extrabold text-white">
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
        <NodeViewContent className="space-y-1 text-sm leading-7 text-slate-900" />
      </NodeViewWrapper>
    );
  }

  if (st === 'textbook') {
    return (
      <NodeViewWrapper className="my-4 overflow-hidden rounded-lg border border-cyan-800 bg-white">
        <div
          className="flex items-center justify-between gap-2 bg-cyan-800 px-3.5 py-1.5 text-white"
          contentEditable={false}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="rounded bg-white/20 px-1.5 py-0.5 text-[11px] font-bold">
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
          <NodeViewContent className="space-y-1 text-sm text-slate-900" />
        </div>
      </NodeViewWrapper>
    );
  }

  if (st === 'academic') {
    return (
      <NodeViewWrapper className="my-4 border-l-2 border-slate-800 py-1 pl-4">
        <div className="mb-1 flex items-center justify-between gap-2" contentEditable={false}>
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
        <NodeViewContent className="space-y-1 font-serif text-sm text-slate-900" />
      </NodeViewWrapper>
    );
  }

  // Default: 'buxiban' (四角 L 型括號框＋浮動圓角標籤)
  return (
    <NodeViewWrapper className={`relative my-5 border border-slate-300 bg-white p-4 pt-5 ${extraBorder}`}>
      {/* 4 L-shaped corner brackets */}
      <span className="pointer-events-none absolute -top-0.5 -left-0.5 h-3.5 w-3.5 border-t-[3px] border-l-[3px] border-slate-900" />
      <span className="pointer-events-none absolute -top-0.5 -right-0.5 h-3.5 w-3.5 border-t-[3px] border-r-[3px] border-slate-900" />
      <span className="pointer-events-none absolute -bottom-0.5 -left-0.5 h-3.5 w-3.5 border-b-[3px] border-l-[3px] border-slate-900" />
      <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 border-b-[3px] border-r-[3px] border-slate-900" />

      <div
        className="mb-2 flex items-center justify-between gap-2"
        contentEditable={false}
      >
        <div className="flex items-center gap-2">
          <span className=" -mt-8 inline-block rounded border-2 border-slate-900 bg-white px-2.5 py-0.5 text-xs font-extrabold text-slate-950">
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
      <NodeViewContent className="space-y-1 text-sm text-slate-900" />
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
    return ReactNodeViewRenderer(CalloutView);
  },
});

// 9. Figure (圖 / 3D 線稿)
function FigureView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const kind = (node.attrs.kind as string) ?? 'svg';
  const caption = (node.attrs.caption as string) ?? '';
  const svgMarkup = (node.attrs.svgMarkup as string) ?? '';
  const imageDataUrl = (node.attrs.imageDataUrl as string) ?? '';

  return (
    <NodeViewWrapper
      className="my-3 rounded-lg border border-slate-300 bg-white p-3 text-center"
      contentEditable={false}
    >
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400 print:hidden">
        <span>圖表（{kind}）</span>
        <button type="button" onClick={deleteNode} className="text-rose-500 cursor-pointer">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {svgMarkup ? (
        <div
          className="mx-auto max-w-md flex justify-center"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : imageDataUrl ? (
        <img src={imageDataUrl} alt={caption || 'figure'} className="mx-auto max-h-64 rounded" />
      ) : (
        <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400">
          可從「3D 立體模組」一鍵插入線稿，或貼上圖片
        </div>
      )}
      <input
        type="text"
        value={caption}
        onChange={(e) => updateAttributes({ caption: e.target.value })}
        placeholder="輸入圖說（選填）"
        className="mt-2 w-full text-center text-xs text-slate-600 focus:bg-slate-50 focus:outline-none"
      />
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
      imageDataUrl: { default: '' },
      widthPercent: { default: 60 },
    };
  },
  parseHTML() {
    return [{ tag: 'figure[data-type="figure"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { 'data-type': 'figure' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FigureView);
  },
});

// 10. PageBreak
function PageBreakView({ deleteNode }: NodeViewProps) {
  return (
    <NodeViewWrapper
      className="my-4 flex items-center gap-2 text-xs text-slate-400 select-none"
      contentEditable={false}
    >
      <div className="flex-1 border-t-2 border-dashed border-slate-300" />
      <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">強制換頁</span>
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
    return ReactNodeViewRenderer(PageBreakView);
  },
});
