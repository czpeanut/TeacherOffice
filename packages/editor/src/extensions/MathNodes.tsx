import { useEffect, useRef, useState } from 'react';
import { InputRule, Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { MathfieldElement } from 'mathlive';
import {
  expandMathShortcut,
  formatCopyableLatex,
  renderMathToHtml,
} from '@lectern/math';
import { Check, Code2, Copy, FlaskConical, Keyboard } from 'lucide-react';

// Configure MathLive global directories once
if (typeof window !== 'undefined') {
  MathfieldElement.fontsDirectory = './mathlive-fonts';
  MathfieldElement.soundsDirectory = null;
}

interface WordStructureBtn {
  label: string;
  title: string;
  insertLatex: string;
}

const WORD_STRUCTURES: WordStructureBtn[] = [
  { label: 'a/b 分數', title: '分數', insertLatex: '\\dfrac{#@}{#?}' },
  { label: 'xⁿ 指數', title: '上標／次方', insertLatex: '^{#?}' },
  { label: 'aₙ 下標', title: '下標', insertLatex: '_{#?}' },
  { label: '√□ 根號', title: '平方根', insertLatex: '\\sqrt{#?}' },
  { label: 'ⁿ√□ 次方根', title: 'n 次方根', insertLatex: '\\sqrt[#?]{#?}' },
  { label: '|□| 絕對值', title: '絕對值', insertLatex: '\\left|#?\\right|' },
  { label: '(□) 括號', title: '自動伸縮括號', insertLatex: '\\left(#?\\right)' },
  { label: '{ 聯立', title: '聯立方程組', insertLatex: '\\begin{cases}#?\\\\#?\\end{cases}' },
  { label: '→ 向量', title: '向量符號', insertLatex: '\\overrightarrow{#?}' },
  { label: 'H₂O 化學', title: '化學式', insertLatex: '\\ce{#?}' },
];

const WORD_SYMBOLS: Array<{ label: string; latex: string }> = [
  { label: '±', latex: '\\pm' },
  { label: '×', latex: '\\times' },
  { label: '÷', latex: '\\div' },
  { label: '≠', latex: '\\neq' },
  { label: '≤', latex: '\\leq' },
  { label: '≥', latex: '\\geq' },
  { label: '≈', latex: '\\approx' },
  { label: '°', latex: '^{\\circ}' },
  { label: '∠', latex: '\\angle' },
  { label: '△', latex: '\\triangle' },
  { label: '//', latex: '\\parallel' },
  { label: '⊥', latex: '\\perp' },
  { label: 'π', latex: '\\pi' },
  { label: '∞', latex: '\\infty' },
  { label: '→', latex: '\\rightarrow' },
  { label: '⇌', latex: '\\rightleftharpoons' },
];

interface WysiwygMathFieldProps {
  value: string;
  onChange: (latex: string) => void;
  onDone: () => void;
  displayMode?: boolean;
}

function WysiwygMathField({ value, onChange, onDone, displayMode }: WysiwygMathFieldProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const [showRawLatex, setShowRawLatex] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const mf = new MathfieldElement();
    mf.value = value;
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.style.minWidth = displayMode ? '320px' : '180px';
    mf.style.width = '100%';
    mf.style.fontSize = displayMode ? '1.25rem' : '1.05rem';
    mf.style.padding = '6px 10px';
    mf.style.borderRadius = '6px';
    mf.style.border = '1px solid #cbd5e1';
    mf.style.background = '#ffffff';
    mf.style.outline = 'none';

    const handleInput = () => {
      onChange(mf.value);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        onDone();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onDone();
      }
    };

    mf.addEventListener('input', handleInput);
    mf.addEventListener('keydown', handleKeyDown);
    host.innerHTML = '';
    host.appendChild(mf);
    mfRef.current = mf;

    setTimeout(() => mf.focus(), 10);

    return () => {
      mf.removeEventListener('input', handleInput);
      mf.removeEventListener('keydown', handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mfRef.current && mfRef.current.value !== value) {
      mfRef.current.value = value;
    }
  }, [value]);

  const insertSnippet = (latex: string) => {
    const mf = mfRef.current;
    if (!mf) return;
    mf.focus();
    mf.insert(latex, { insertionMode: 'replaceSelection', selectionMode: 'placeholder' });
    onChange(mf.value);
  };

  return (
    <div className="space-y-2" contentEditable={false}>
      {/* Visual WYSIWYG MathLive Input */}
      <div ref={hostRef} />

      {/* Word-style Equation Structure Buttons */}
      <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-2">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
          <span>結構（點擊直接套用，用方向鍵移動輸入）</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => mfRef.current?.executeCommand('toggleVirtualKeyboard')}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer"
              title="開啟數學虛擬鍵盤"
            >
              <Keyboard className="h-3 w-3" /> 鍵盤
            </button>
            <button
              type="button"
              onClick={() => setShowRawLatex((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] cursor-pointer ${
                showRawLatex
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
              title="顯示進階 LaTeX 原始碼"
            >
              <Code2 className="h-3 w-3" /> LaTeX
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1">
          {WORD_STRUCTURES.map((st) => (
            <button
              key={st.label}
              type="button"
              onClick={() => insertSnippet(st.insertLatex)}
              title={st.title}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:border-indigo-500 hover:bg-indigo-50 cursor-pointer"
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1 border-t border-slate-200 pt-1.5">
          {WORD_SYMBOLS.map((sym) => (
            <button
              key={sym.label}
              type="button"
              onClick={() => insertSnippet(sym.latex)}
              className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:border-indigo-500 hover:bg-indigo-50 cursor-pointer"
            >
              {sym.label}
            </button>
          ))}
        </div>

        {showRawLatex && (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(expandMathShortcut(e.target.value))}
            placeholder="進階：直接貼上或修改 LaTeX 語法"
            className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs focus:border-indigo-500 focus:outline-none"
          />
        )}
      </div>
    </div>
  );
}

const MATH_STOP_EVENT_OPTIONS = {
  stopEvent: ({ event }: { event: Event }) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('input, textarea, select, button, math-field'));
  },
};

function MathInlineView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const latex = (node.attrs.latex as string) ?? '';
  const chemistry = Boolean(node.attrs.chemistry);
  const [editing, setEditing] = useState(latex === '');
  const [copied, setCopied] = useState(false);

  const commit = () => {
    setEditing(false);
    editor.commands.focus();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatCopyableLatex(latex, false));
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <NodeViewWrapper as="span" className="relative inline-block align-baseline mx-0.5">
      <span
        onClick={() => setEditing(true)}
        className={`inline-flex items-center rounded px-1.5 py-0.5 cursor-pointer transition-colors ${
          selected || editing
            ? 'bg-indigo-100 ring-1 ring-indigo-500'
            : 'bg-slate-100/80 hover:bg-indigo-50'
        }`}
        title="點擊以 Word 方程式編輯器修改"
        dangerouslySetInnerHTML={{
          __html: renderMathToHtml(latex || '\\square', { displayMode: false, chemistry }),
        }}
      />
      {editing && (
        <div
          className="fixed sm:absolute left-4 sm:left-0 top-1/3 sm:top-full z-50 mt-1.5 w-[420px] max-w-[92vw] rounded-lg border border-slate-300 bg-white p-3 shadow-xl"
          contentEditable={false}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">方程式編輯器</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => updateAttributes({ chemistry: !chemistry })}
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs cursor-pointer ${
                  chemistry
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-700'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" /> 化學式
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                title="複製 TeX"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={commit}
                className="rounded bg-indigo-600 px-3 py-0.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                完成
              </button>
            </div>
          </div>

          <WysiwygMathField
            value={latex}
            onChange={(next) => updateAttributes({ latex: next })}
            onDone={commit}
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const MathInlineExtension = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      latex: { default: '' },
      chemistry: { default: false },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="math-inline"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'math-inline' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathInlineView, MATH_STOP_EVENT_OPTIONS);
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\$([^$\n]+)\$$/,
        handler: ({ state, range, match }) => {
          const latex = expandMathShortcut(match[1].trim());
          const node = this.type.create({ latex });
          state.tr.replaceWith(range.from, range.to, node);
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      'Mod-m': () =>
        this.editor.chain().focus().insertContent({ type: 'mathInline', attrs: { latex: '' } }).run(),
    };
  },
});

function MathBlockView({ node, updateAttributes, selected }: NodeViewProps) {
  const latex = (node.attrs.latex as string) ?? '';
  const chemistry = Boolean(node.attrs.chemistry);
  const [editing, setEditing] = useState(latex === '');

  return (
    <NodeViewWrapper
      className={`my-3 rounded-lg border p-3 transition-colors ${
        selected || editing ? 'border-indigo-500 bg-indigo-50/30' : 'border-slate-200 bg-slate-50/50'
      }`}
    >
      {!editing ? (
        <div
          onClick={() => setEditing(true)}
          className="flex min-h-[2.5rem] cursor-pointer items-center justify-center py-1"
          title="點擊開啟視覺化方程式編輯器"
          dangerouslySetInnerHTML={{
            __html: renderMathToHtml(latex || '\\dfrac{a}{b}', { displayMode: true, chemistry }),
          }}
        />
      ) : (
        <div contentEditable={false} className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">獨立方程式編輯器</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateAttributes({ chemistry: !chemistry })}
                className={`rounded border px-2 py-0.5 text-xs cursor-pointer ${
                  chemistry ? 'border-emerald-400 bg-emerald-100 text-emerald-700' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                化學式 (mhchem)
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                完成
              </button>
            </div>
          </div>

          <WysiwygMathField
            value={latex}
            displayMode
            onChange={(next) => updateAttributes({ latex: next })}
            onDone={() => setEditing(false)}
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const MathBlockExtension = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      latex: { default: '' },
      numbered: { default: false },
      chemistry: { default: false },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="math-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'math-block' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView, MATH_STOP_EVENT_OPTIONS);
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-m': () =>
        this.editor.chain().focus().insertContent({ type: 'mathBlock', attrs: { latex: '' } }).run(),
    };
  },
});
