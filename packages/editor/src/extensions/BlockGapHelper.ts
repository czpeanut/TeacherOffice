import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { QuestionPickerOpenRequest } from '../EditorContext.js';

export interface BlockGapHelperOptions {
  getOnOpenQuestionPicker?: () => ((req?: QuestionPickerOpenRequest) => void) | undefined;
}

const STRUCTURAL_BLOCK_TYPES = new Set([
  'callout',
  'example',
  'exercise',
  'table',
  'figureBox',
  'titleBar',
  'subtitleBar',
  'questionGroup',
  'pageBreak',
  'mathBlock',
  'examHeader',
  'blockquote',
  'bulletList',
  'orderedList',
  'codeBlock',
  'horizontalRule',
]);

const blockGapHelperKey = new PluginKey('blockGapHelper');

function makeShortId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function createHelperWidget(
  pos: number,
  editor: Editor,
  getOnOpenQuestionPicker?: () => ((req?: QuestionPickerOpenRequest) => void) | undefined,
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className =
    'lectern-gap-helper group/gap relative my-1 flex h-5 items-center justify-center select-none print:hidden';
  wrapper.setAttribute('contenteditable', 'false');
  wrapper.dataset.gapPos = String(pos);

  // Subtle horizontal guide line (clicking the gap track itself inserts a blank line to press Enter)
  const line = document.createElement('div');
  line.className =
    'pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 border-t border-dashed border-slate-300 transition-colors group-hover/gap:border-indigo-600';
  wrapper.appendChild(line);

  const insertBlankLine = () => {
    const safePos = Math.max(0, Math.min(pos, editor.state.doc.content.size));
    editor
      .chain()
      .focus()
      .insertContentAt(safePos, { type: 'paragraph' })
      .setTextSelection(safePos + 1)
      .run();
  };

  wrapper.addEventListener('mousedown', (e) => {
    if (e.target === wrapper) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
  wrapper.addEventListener('click', (e) => {
    if (e.target === wrapper) {
      e.preventDefault();
      e.stopPropagation();
      insertBlankLine();
    }
  });

  // Compact pills: 1-click "↵ 換行" + "+ 插入"
  const compactGroup = document.createElement('div');
  compactGroup.className = 'relative z-10 inline-flex items-center gap-1 group-hover/gap:hidden';

  const enterBtn = document.createElement('button');
  enterBtn.type = 'button';
  enterBtn.title = '在兩個元件中間插入空白行（可直接按 Enter 換行或打字）';
  enterBtn.className =
    'inline-flex h-4 items-center gap-1 border border-slate-300 bg-white px-2 text-[10px] font-semibold text-slate-500 transition-all hover:border-indigo-700 hover:bg-indigo-50 hover:text-indigo-800 cursor-text';
  enterBtn.innerHTML =
    '<svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/></svg><span>點此換行</span>';
  enterBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  enterBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    insertBlankLine();
  });

  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.title = '在此處插入觀念框、例題或題庫題目';
  triggerBtn.className =
    'inline-flex h-4 items-center gap-1 border border-slate-300 bg-white px-2 text-[10px] font-bold text-slate-500 transition-all hover:border-indigo-700 hover:bg-indigo-50 hover:text-indigo-800 cursor-pointer';
  triggerBtn.innerHTML =
    '<svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg><span>插入</span>';

  compactGroup.appendChild(enterBtn);
  compactGroup.appendChild(triggerBtn);
  wrapper.appendChild(compactGroup);

  // Expanded quick-insert bar (shown on hover or when toggled open on touch/click)
  const bar = document.createElement('div');
  bar.className =
    'relative z-20 hidden group-hover/gap:inline-flex items-center gap-1 border border-indigo-700 bg-white px-1.5 py-0.5 shadow-sm';

  const setExpanded = (open: boolean) => {
    if (open) {
      bar.classList.remove('hidden');
      bar.classList.add('inline-flex');
      compactGroup.classList.add('hidden');
    } else {
      bar.classList.add('hidden');
      bar.classList.remove('inline-flex');
      compactGroup.classList.remove('hidden');
    }
  };

  triggerBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  triggerBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const isOpen = bar.classList.contains('inline-flex');
    setExpanded(!isOpen);
  });

  const makeActionBtn = (
    label: string,
    title: string,
    svgInner: string,
    primary: boolean,
    onClick: () => void,
  ) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = title;
    btn.className = primary
      ? 'inline-flex h-5 items-center gap-1 bg-indigo-700 px-2 text-[10px] font-bold text-white hover:bg-indigo-800 cursor-pointer'
      : 'inline-flex h-5 items-center gap-1 border border-slate-200 bg-slate-50 px-1.5 text-[10px] font-semibold text-slate-700 hover:border-indigo-700 hover:bg-indigo-50 hover:text-indigo-800 cursor-pointer';
    btn.innerHTML = `${svgInner}<span>${label}</span>`;
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setExpanded(false);
      onClick();
    });
    return btn;
  };

  // 1. Insert blank paragraph (solves Word table-between-table / block-between-block cursor placement)
  bar.appendChild(
    makeActionBtn(
      '空白行',
      '在兩個物件之間插入可輸入文字的空白段落',
      '<svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/></svg>',
      false,
      () => {
        const safePos = Math.max(0, Math.min(pos, editor.state.doc.content.size));
        editor
          .chain()
          .focus()
          .insertContentAt(safePos, { type: 'paragraph' })
          .setTextSelection(safePos + 1)
          .run();
      },
    ),
  );

  // 2. Insert concept callout
  bar.appendChild(
    makeActionBtn(
      '觀念框',
      '在此處插入可編修觀念框',
      '<svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
      false,
      () => {
        const safePos = Math.max(0, Math.min(pos, editor.state.doc.content.size));
        editor
          .chain()
          .focus()
          .insertContentAt(safePos, {
            type: 'callout',
            attrs: { kind: 'concept', title: '核心觀念補充' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: '（請輸入觀念說明）' }] }],
          })
          .run();
      },
    ),
  );

  // 3. Insert blank example
  bar.appendChild(
    makeActionBtn(
      '例題',
      '在此處插入空白例題',
      '<svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
      false,
      () => {
        const safePos = Math.max(0, Math.min(pos, editor.state.doc.content.size));
        editor
          .chain()
          .focus()
          .insertContentAt(safePos, {
            type: 'example',
            attrs: { id: makeShortId('ex'), title: '隨堂例題' },
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '（請輸入例題題目內容）' }] },
              {
                type: 'solution',
                attrs: { teacherOnly: true, shortAnswer: '' },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: '（請輸入教師詳解）' }] }],
              },
            ],
          })
          .run();
      },
    ),
  );

  // 4. Insert blank exercise
  bar.appendChild(
    makeActionBtn(
      '練習題',
      '在此處插入空白練習題',
      '<svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
      false,
      () => {
        const safePos = Math.max(0, Math.min(pos, editor.state.doc.content.size));
        editor
          .chain()
          .focus()
          .insertContentAt(safePos, {
            type: 'exercise',
            attrs: { id: makeShortId('q'), points: 5 },
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '（請輸入練習題題幹）' }] },
              { type: 'answerSpace', attrs: { mode: 'lines', amount: 3 } },
              {
                type: 'solution',
                attrs: { teacherOnly: true, shortAnswer: '' },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: '參考答案：' }] }],
              },
            ],
          })
          .run();
      },
    ),
  );

  // 5. Open scoped question picker at this exact position
  const openPicker = getOnOpenQuestionPicker?.();
  if (openPicker) {
    bar.appendChild(
      makeActionBtn(
        '題庫抽題',
        '開啟範圍題庫並直接插入到此位置',
        '<svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M12 8v6M9 11h6"/></svg>',
        true,
        () => {
          const safePos = Math.max(0, Math.min(pos, editor.state.doc.content.size));
          getOnOpenQuestionPicker?.()?.({
            afterPos: safePos,
            defaultAs: 'exercise',
          });
        },
      ),
    );
  }

  wrapper.appendChild(bar);
  return wrapper;
}

export const BlockGapHelperExtension = Extension.create<BlockGapHelperOptions>({
  name: 'blockGapHelper',

  addOptions() {
    return {
      getOnOpenQuestionPicker: undefined,
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const getOnOpenQuestionPicker = this.options.getOnOpenQuestionPicker;

    return [
      new Plugin({
        key: blockGapHelperKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            const { doc } = state;

            let prevWasBlock = false;
            doc.forEach((node, offset, index) => {
              const isBlock = STRUCTURAL_BLOCK_TYPES.has(node.type.name);
              // Insert helper between any two consecutive structural blocks
              // (e.g., example<->example, callout<->example, table<->table, figure<->exercise)
              if (index > 0 && isBlock && prevWasBlock) {
                const pos = offset;
                decorations.push(
                  Decoration.widget(
                    pos,
                    () => createHelperWidget(pos, editor, getOnOpenQuestionPicker),
                    {
                      side: -1,
                      key: `gap-${pos}-${node.type.name}`,
                      stopEvent: () => true,
                      ignoreMutation: () => true,
                    },
                  ),
                );
              }
              prevWasBlock = isBlock;
            });

            // Also add a helper after the final block if the document ends with a structural block
            if (doc.lastChild && STRUCTURAL_BLOCK_TYPES.has(doc.lastChild.type.name)) {
              const endPos = doc.content.size;
              decorations.push(
                Decoration.widget(
                  endPos,
                  () => createHelperWidget(endPos, editor, getOnOpenQuestionPicker),
                  {
                    side: 1,
                    key: `gap-end-${endPos}`,
                    stopEvent: () => true,
                    ignoreMutation: () => true,
                  },
                ),
              );
            }

            return DecorationSet.create(doc, decorations);
          },
        },
      }),
    ];
  },
});
