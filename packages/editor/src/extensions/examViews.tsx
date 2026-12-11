/**
 * 考卷版面（examMode）的呈現：抬頭、大題列、題號與作答括號。
 * 五種 styleTheme 在考卷版面各對應一款考卷設計（見 EXAM_STYLE_THEMES）。
 * 編輯工具一律以絕對定位浮在區塊上方，不佔版面，列印時不顯示，所以編輯畫面與列印完全一致。
 */
import type { ReactNode } from 'react';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import type { DocumentStyleTheme } from '@lectern/model';
import { MathEditableText } from './TeacherNodes.js';

export const EXAM_CSS = `
.ProseMirror { counter-reset: lp-q; }
.lp-exam-q { counter-increment: lp-q; }
.lp-exam-qnum::before { content: counter(lp-q); }
.lp-exam-q-body > * { margin-top: 0 !important; margin-bottom: 0.2em !important; }
.lp-exam-q-body > p { line-height: 1.75; }
.lp-float-tools { visibility: hidden; }
.lp-hover-scope:hover > .lp-float-tools,
.lp-hover-scope:focus-within > .lp-float-tools { visibility: visible; }
.lp-print-mode .lp-float-tools { display: none !important; }
`;

let examCssInstalled = false;
export function ensureExamCss() {
  if (examCssInstalled || typeof document === 'undefined') return;
  const el = document.createElement('style');
  el.dataset.lecternExam = '1';
  el.textContent = EXAM_CSS;
  document.head.appendChild(el);
  examCssInstalled = true;
}

/** 浮動工具列：不佔版面空間 */
export function FloatTools({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-lp-chrome=""
      contentEditable={false}
      className={`lp-float-tools absolute right-0 -top-7 z-20 flex items-center gap-1 border border-slate-300 bg-white px-1 py-0.5 text-[11px] text-slate-600 shadow-sm print:hidden ${className}`}
    >
      {children}
    </div>
  );
}

function AutoInput({
  value,
  onChange,
  placeholder,
  className = '',
  minCh = 2,
  padEm = 0.2,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  minCh?: number;
  padEm?: number;
}) {
  let w = 0;
  for (const ch of value || placeholder || '') w += /[\u2E80-\uFFFF]/.test(ch) ? 1 : ch === ' ' ? 0.28 : 0.52;
  const len = Math.max(minCh, w + padEm);
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={{ width: `${len}em`, maxWidth: '100%' }}
      className={`bg-transparent focus:bg-slate-50 focus:outline-none ${className}`}
    />
  );
}

// ---------------------------------------------------------------------------
// 大題列
// ---------------------------------------------------------------------------

export function ExamSectionBar({
  theme,
  node,
  updateAttributes,
  deleteButton,
}: {
  theme: DocumentStyleTheme;
  node: NodeViewProps['node'];
  updateAttributes: NodeViewProps['updateAttributes'];
  deleteButton: ReactNode;
}) {
  const tag = (node.attrs.tag as string) ?? '一';
  const title = (node.attrs.title as string) ?? '';
  const note = (node.attrs.note as string) ?? '';
  const tagInput = (cls = '') => (
    <AutoInput value={tag} onChange={(v) => updateAttributes({ tag: v })} placeholder="一" minCh={1} padEm={0.05} className={`text-center ${cls}`} />
  );
  const titleInput = (cls = '') => (
    <MathEditableText
      value={title}
      onChange={(v) => updateAttributes({ title: v })}
      placeholder="大題名稱（如：單一選擇題）"
      className={`bg-transparent ${cls}`}
    />
  );
  const noteInput = (cls = '') => (
    <AutoInput
      value={note}
      onChange={(v) => updateAttributes({ note: v })}
      placeholder="每題 4 分，共 40 分"
      className={cls}
    />
  );
  const tools = <FloatTools className="-top-6">{deleteButton}</FloatTools>;

  if (theme === 'textbook') {
    return (
      <NodeViewWrapper className="lp-hover-scope relative my-3" contentEditable={false}>
        {tools}
        <div className="flex items-baseline gap-1 border-y border-black bg-slate-200 px-2 py-1 font-bold text-black">
          {tagInput('font-bold')}
          <span>、</span>
          {titleInput('font-bold')}
          <span className="ml-auto font-normal text-[0.85em]">{noteInput('text-right')}</span>
        </div>
      </NodeViewWrapper>
    );
  }

  if (theme === 'magazine') {
    return (
      <NodeViewWrapper className="lp-hover-scope relative mb-2 mt-4" contentEditable={false}>
        {tools}
        <div className="border-l-[5px] border-black pl-2.5 font-serif text-black">
          <div className="flex items-baseline gap-0.5 text-[1.1em] font-bold">
            <span>第</span>
            {tagInput('text-center font-bold')}
            <span>部分：</span>
            {titleInput('font-bold')}
          </div>
          <div className="text-[0.82em] text-slate-700">{noteInput()}</div>
        </div>
      </NodeViewWrapper>
    );
  }

  if (theme === 'notebook') {
    return (
      <NodeViewWrapper className="lp-hover-scope relative my-3" contentEditable={false}>
        {tools}
        <div className="flex items-center justify-between gap-2 border-b-2 border-black pb-1 text-black">
          <div className="flex min-w-0 items-baseline gap-0.5 font-bold">
            {tagInput('font-bold')}
            <span>、</span>
            {titleInput('font-bold')}
            <span className="ml-1 text-[0.82em] font-normal">（{noteInput()}）</span>
          </div>
          <div className="flex h-8 shrink-0 items-stretch border border-black text-[0.8em]">
            <span className="flex items-center border-r border-black px-1.5">得分</span>
            <span className="w-14" />
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  if (theme === 'academic') {
    return (
      <NodeViewWrapper className="lp-hover-scope relative mb-1.5 mt-3" contentEditable={false}>
        {tools}
        <div className="flex items-baseline gap-0.5 border-b border-black pb-0.5 text-[0.95em] font-bold text-black">
          {tagInput('font-bold')}
          <span>、</span>
          {titleInput('font-bold')}
          <span className="ml-auto text-[0.85em] font-normal">{noteInput('text-right')}</span>
        </div>
      </NodeViewWrapper>
    );
  }

  // buxiban：段考標準
  return (
    <NodeViewWrapper className="lp-hover-scope relative mb-1.5 mt-3.5" contentEditable={false}>
      {tools}
      <div className="flex flex-wrap items-baseline gap-0.5 text-[1.05em] font-bold text-black">
        {tagInput('font-bold')}
        <span>、</span>
        {titleInput('font-bold')}
        <span className="text-[0.85em] font-normal">（{noteInput()}）</span>
      </div>
    </NodeViewWrapper>
  );
}

// ---------------------------------------------------------------------------
// 題號
// ---------------------------------------------------------------------------

/** 這些樣式在選擇題前加「（ ）」作答括號 */
export function examUsesAnswerBracket(theme: DocumentStyleTheme): boolean {
  return theme === 'buxiban' || theme === 'notebook';
}

export function ExamQuestionNumber({ theme, isChoice }: { theme: DocumentStyleTheme; isChoice: boolean }) {
  const bracket = isChoice && examUsesAnswerBracket(theme) ? (
    <span className="mr-0.5 whitespace-pre">{'（\u3000）'}</span>
  ) : null;
  if (theme === 'magazine') {
    return (
      <span contentEditable={false} className="mr-1.5 mt-[0.3em] inline-flex shrink-0 items-start select-none">
        <span className="lp-exam-qnum inline-flex h-[1.3em] min-w-[1.3em] items-center justify-center bg-black px-0.5 text-[0.82em] font-bold leading-none text-white" />
      </span>
    );
  }
  if (theme === 'notebook') {
    return (
      <span contentEditable={false} className="mr-1 inline-flex shrink-0 items-baseline leading-[1.75] select-none">
        {bracket}
        <span className="lp-exam-qnum inline-flex min-w-[1.5em] items-center justify-center border border-black px-0.5 text-[0.85em] font-bold leading-[1.35]" />
      </span>
    );
  }
  const weight = theme === 'textbook' ? 'font-bold' : '';
  return (
    <span contentEditable={false} className={`mr-1 inline-flex shrink-0 items-baseline leading-[1.75] select-none ${weight}`}>
      {bracket}
      <span className="lp-exam-qnum" />.
    </span>
  );
}

export function ExamQuestionShell({
  theme,
  isChoice,
  tools,
}: {
  theme: DocumentStyleTheme;
  isChoice: boolean;
  tools: ReactNode;
}) {
  return (
    <NodeViewWrapper className="lp-exam-q lp-hover-scope relative my-2 text-black">
      <FloatTools>{tools}</FloatTools>
      <div className="flex items-start">
        <ExamQuestionNumber theme={theme} isChoice={isChoice} />
        <NodeViewContent className="lp-exam-q-body min-w-0 flex-1" />
      </div>
    </NodeViewWrapper>
  );
}

// ---------------------------------------------------------------------------
// 抬頭
// ---------------------------------------------------------------------------

export interface ExamHeaderFields {
  schoolName: string;
  examTitle: string;
  subjectLabel: string;
  showStudentFields: boolean;
  showScoreBox: boolean;
}

export function ExamHeaderBody({
  theme,
  f,
  update,
}: {
  theme: DocumentStyleTheme;
  f: ExamHeaderFields;
  update: (patch: Record<string, unknown>) => void;
}) {
  const school = (cls: string) => (
    <input
      type="text"
      value={f.schoolName}
      onChange={(e) => update({ schoolName: e.target.value })}
      placeholder="學校名稱"
      className={`w-full bg-transparent focus:bg-slate-50 focus:outline-none ${cls}`}
    />
  );
  const title = (cls: string) => (
    <AutoInput value={f.examTitle} onChange={(v) => update({ examTitle: v })} placeholder="114 學年度第 1 學期第一次段考" className={cls} />
  );
  const subject = (cls: string) => (
    <AutoInput value={f.subjectLabel} onChange={(v) => update({ subjectLabel: v })} placeholder="數學科" className={cls} />
  );
  const scoreBox = f.showScoreBox ? (
    <div className="flex h-14 w-20 shrink-0 flex-col border border-black text-[0.8em]">
      <span className="border-b border-black text-center">得分</span>
      <span className="flex-1" />
    </div>
  ) : null;

  if (theme === 'textbook') {
    return (
      <table className="!my-0 w-full border-collapse text-black [&_td]:!border [&_td]:!border-black [&_td]:!p-1.5">
        <tbody>
          <tr>
            <td colSpan={6} className="text-center">
              {school('text-center text-[1.15em] font-bold')}
              <div className="flex justify-center gap-2 font-bold">
                {title('text-center font-bold')}
                {subject('text-center font-bold')}
              </div>
            </td>
            {f.showScoreBox && (
              <td rowSpan={f.showStudentFields ? 2 : 1} className="w-20 align-top text-center text-[0.8em]">
                得分
              </td>
            )}
          </tr>
          {f.showStudentFields && (
            <tr className="text-[0.9em]">
              <td className="w-12 text-center">班級</td>
              <td />
              <td className="w-12 text-center">座號</td>
              <td />
              <td className="w-12 text-center">姓名</td>
              <td className="w-1/3" />
            </tr>
          )}
        </tbody>
      </table>
    );
  }

  const fieldsRow = (cls: string) =>
    f.showStudentFields ? (
      <div className={`flex flex-wrap justify-between gap-3 text-[0.92em] ${cls}`}>
        <span>＿＿年＿＿班</span>
        <span>座號：＿＿＿</span>
        <span>姓名：＿＿＿＿＿＿＿</span>
      </div>
    ) : null;

  if (theme === 'magazine') {
    return (
      <div className="border-b border-t-[3px] border-black py-2 font-serif text-black">
        <div className="flex items-start gap-3">
          <div className="flex-1 text-center">
            {school('text-center text-[1.3em] font-bold tracking-wide')}
            <div className="flex justify-center gap-2 text-[1.02em]">
              {title('text-center')}
              {subject('text-center font-bold')}
            </div>
          </div>
          {scoreBox}
        </div>
        {fieldsRow('mt-2 border-t border-black pt-1.5')}
      </div>
    );
  }

  if (theme === 'notebook') {
    return (
      <div className="border-2 border-black p-2.5 text-black">
        <div className="flex items-stretch gap-3">
          <div className="flex-1">
            {school('text-[1.15em] font-bold')}
            <div className="flex gap-2 font-bold">
              {title('')}
              {subject('')}
            </div>
            {fieldsRow('mt-2')}
          </div>
          {f.showScoreBox && (
            <div className="flex w-24 shrink-0 flex-col border-2 border-black text-center text-[0.85em]">
              <span className="border-b-2 border-black font-bold">總分</span>
              <span className="flex-1" />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (theme === 'academic') {
    return (
      <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-black pb-1 text-black">
        <div className="flex min-w-0 items-baseline gap-2 font-bold">
          <AutoInput value={f.schoolName} onChange={(v) => update({ schoolName: v })} placeholder="學校" className="font-bold" />
          {title('font-bold')}
          {subject('font-bold')}
        </div>
        {f.showStudentFields && (
          <div className="flex gap-3 text-[0.88em]">
            <span>班級＿＿</span>
            <span>座號＿＿</span>
            <span>姓名＿＿＿＿＿</span>
          </div>
        )}
        {f.showScoreBox && <span className="text-[0.88em]">得分＿＿＿</span>}
      </div>
    );
  }

  // buxiban：段考標準
  return (
    <div className="border-b-2 border-black pb-2 text-black">
      <div className="flex items-start gap-3">
        <div className="flex-1 text-center">
          {school('text-center text-[1.25em] font-bold tracking-wider')}
          <div className="mt-0.5 flex justify-center gap-2 text-[1.05em] font-bold">
            {title('text-center font-bold')}
            {subject('text-center font-bold')}
          </div>
        </div>
        {scoreBox}
      </div>
      {fieldsRow('mt-2')}
    </div>
  );
}
