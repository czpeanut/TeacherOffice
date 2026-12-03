import { useEffect, useRef, useState } from 'react';
import { InputRule, Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import {
  expandMathShortcut,
  formatCopyableLatex,
  MATH_SHORTCUTS,
  renderMathToHtml,
} from '@lectern/math';
import { Check, Copy, FlaskConical } from 'lucide-react';

function MathInlineView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const latex = (node.attrs.latex as string) ?? '';
  const chemistry = Boolean(node.attrs.chemistry);
  const [editing, setEditing] = useState(latex === '');
  const [draft, setDraft] = useState(latex);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(latex);
  }, [latex]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
    }
  }, [editing]);

  const commit = (nextVal: string) => {
    const expanded = expandMathShortcut(nextVal);
    updateAttributes({ latex: expanded });
    setDraft(expanded);
    setEditing(false);
    editor.commands.focus();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatCopyableLatex(draft, false));
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // ignore clipboard errors in restricted environments
    }
  };

  return (
    <NodeViewWrapper as="span" className="relative inline-block align-baseline mx-0.5">
      <span
        onClick={() => setEditing(true)}
        className={`inline-flex items-center rounded px-1 py-0.5 cursor-pointer transition-colors ${
          selected || editing
            ? 'bg-indigo-100 ring-1 ring-indigo-500'
            : 'bg-slate-100/80 hover:bg-indigo-50'
        }`}
        title="點擊編輯公式"
        dangerouslySetInnerHTML={{
          __html: renderMathToHtml(draft || '\\square', { displayMode: false, chemistry }),
        }}
      />
      {editing && (
        <div
          className="absolute left-0 top-full z-40 mt-1 w-80 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg"
          contentEditable={false}
        >
          <div className="mb-1.5 flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                updateAttributes({ latex: expandMathShortcut(e.target.value) });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') {
                  e.preventDefault();
                  commit(draft);
                }
              }}
              placeholder="輸入 LaTeX，例如 \dfrac{1}{2} 或 H2O"
              className="flex-1 rounded-md border border-slate-300 px-2 py-1 font-mono text-xs focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => updateAttributes({ chemistry: !chemistry })}
              className={`rounded p-1 text-xs cursor-pointer ${
                chemistry ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
              }`}
              title="切換化學式 (mhchem)"
            >
              <FlaskConical className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded bg-slate-100 p-1 text-slate-600 hover:bg-slate-200 cursor-pointer"
              title="複製為 $\dfrac{}{}$"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {MATH_SHORTCUTS.slice(0, 7).map((sc) => (
              <button
                key={sc.trigger}
                type="button"
                onClick={() => {
                  const next = `${draft}${sc.latex.replace('#0', '').replace('#?', '')}`;
                  setDraft(next);
                  updateAttributes({ latex: next });
                  inputRef.current?.focus();
                }}
                className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
              >
                {sc.trigger}
              </button>
            ))}
            <button
              type="button"
              onClick={() => commit(draft)}
              className="ml-auto rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-700 cursor-pointer"
            >
              完成
            </button>
          </div>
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
    return ReactNodeViewRenderer(MathInlineView);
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
  const [draft, setDraft] = useState(latex);

  useEffect(() => {
    setDraft(latex);
  }, [latex]);

  return (
    <NodeViewWrapper
      className={`my-3 rounded-xl border p-3 transition-colors ${
        selected ? 'border-indigo-500 bg-indigo-50/30' : 'border-slate-200 bg-slate-50/50'
      }`}
    >
      <div
        onClick={() => setEditing(true)}
        className="flex min-h-[2.5rem] cursor-pointer items-center justify-center py-1"
        dangerouslySetInnerHTML={{
          __html: renderMathToHtml(draft || '\\dfrac{a}{b}', { displayMode: true, chemistry }),
        }}
      />
      {editing && (
        <div className="mt-2 flex items-center gap-2 border-t border-slate-200 pt-2" contentEditable={false}>
          <input
            type="text"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              updateAttributes({ latex: expandMathShortcut(e.target.value) });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                setEditing(false);
              }
            }}
            placeholder="輸入獨立公式 LaTeX..."
            className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => updateAttributes({ chemistry: !chemistry })}
            className={`rounded-md px-2 py-1 text-xs cursor-pointer ${
              chemistry ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'
            }`}
          >
            mhchem
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
          >
            完成
          </button>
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
    return ReactNodeViewRenderer(MathBlockView);
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-m': () =>
        this.editor.chain().focus().insertContent({ type: 'mathBlock', attrs: { latex: '' } }).run(),
    };
  },
});
