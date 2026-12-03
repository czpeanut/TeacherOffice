import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import type { ChoiceStyle } from '@lectern/model';
import {
  Bold,
  BookOpenCheck,
  Columns2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Heading2,
  Italic,
  List,
  Plus,
  Redo2,
  Scissors,
  Sigma,
  Sparkles,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { EditorContext, type EditionMode } from './EditorContext.js';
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
  ZhuyinExtension,
} from './extensions/TeacherNodes.js';

export interface HandoutEditorProps {
  chapterId: string;
  initialContent: Record<string, unknown>;
  edition: EditionMode;
  onEditionChange: (mode: EditionMode) => void;
  choiceStyle: ChoiceStyle;
  onChange: (docJson: Record<string, unknown>) => void;
  onSplitChapter?: (beforeContent: unknown[], afterContent: unknown[]) => void;
  onSendToBoard?: (nodeJson: Record<string, unknown>, label: string) => void;
  onSaveToBank?: (nodeJson: Record<string, unknown>) => void;
  onEditorReady?: (editor: Editor) => void;
}

interface SlashCommandItem {
  id: string;
  label: string;
  desc: string;
  run: (editor: Editor) => void;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'examHeader',
    label: '考卷標頭',
    desc: '校名、考試別、班級座號姓名欄、總分欄',
    run: (ed) => ed.chain().focus().insertContent({ type: 'examHeader' }).run(),
  },
  {
    id: 'example',
    label: '例題',
    desc: '自動編號例題區塊',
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
    label: '詳解（教師版專用）',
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

export function HandoutEditor({
  chapterId,
  initialContent,
  edition,
  onEditionChange,
  choiceStyle,
  onChange,
  onSplitChapter,
  onSendToBoard,
  onSaveToBank,
  onEditorReady,
}: HandoutEditorProps) {
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const lastChapterIdRef = useRef(chapterId);

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: '輸入文字、打 $ 插入公式，或輸入 / 插入教材積木…',
      }),
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
      MathInlineExtension,
      MathBlockExtension,
      ExamHeaderExtension,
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
    ],
    [],
  );

  const editor = useEditor({
    extensions,
    content: initialContent,
    onUpdate({ editor: ed }) {
      const json = ed.getJSON() as Record<string, unknown>;
      onChange(json);

      // Simple `/` slash trigger detection at end of current text block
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
    return <div className="p-8 text-sm text-slate-400">正在初始化教材編輯器…</div>;
  }

  return (
    <EditorContext.Provider value={{ edition, choiceStyle, onSendToBoard, onSaveToBank }}>
      <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs">
        {/* Top Toolbar */}
        <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/95 px-3 py-2 backdrop-blur-xs rounded-t-2xl">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => editor.chain().focus().undo().run()}
              disabled={!editor.can().undo()}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
              title="復原"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().redo().run()}
              disabled={!editor.can().redo()}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
              title="重做"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <div className="mx-1 h-4 w-px bg-slate-300" />
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              className={`rounded p-1.5 cursor-pointer ${
                editor.isActive('heading', { level: 2 })
                  ? 'bg-indigo-100 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
              title="節標題"
            >
              <Heading2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBold().run()}
              className={`rounded p-1.5 cursor-pointer ${
                editor.isActive('bold')
                  ? 'bg-indigo-100 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
              title="粗體"
            >
              <Bold className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className={`rounded p-1.5 cursor-pointer ${
                editor.isActive('italic')
                  ? 'bg-indigo-100 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
              title="斜體"
            >
              <Italic className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              className={`rounded p-1.5 cursor-pointer ${
                editor.isActive('bulletList')
                  ? 'bg-indigo-100 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
              title="項目清單"
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }
              className="rounded p-1.5 text-slate-600 hover:bg-slate-200/70 cursor-pointer"
              title="插入表格"
            >
              <TableIcon className="h-4 w-4" />
            </button>
            <div className="mx-1 h-4 w-px bg-slate-300" />
            <button
              type="button"
              onClick={() =>
                editor.chain().focus().insertContent({ type: 'mathInline', attrs: { latex: '' } }).run()
              }
              className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
              title="插入行內公式 (Ctrl+M)"
            >
              <Sigma className="h-3.5 w-3.5" /> 公式
            </button>
            <button
              type="button"
              onClick={() =>
                editor.chain().focus().insertContent({ type: 'cloze', attrs: { answer: '答案' } }).run()
              }
              className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
            >
              <UnderlineIcon className="h-3.5 w-3.5" /> 填空
            </button>
            <button
              type="button"
              onClick={() => setSlashOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> 插入積木 (/)
            </button>
            {onSplitChapter && (
              <button
                type="button"
                onClick={handleSplitAtCursor}
                className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-xs font-medium text-slate-600 border border-slate-200 hover:bg-slate-100 cursor-pointer"
                title="從游標所在區塊分割成新章節"
              >
                <Scissors className="h-3.5 w-3.5" /> 分割章節
              </button>
            )}
          </div>

          {/* Student / Teacher Edition Toggle */}
          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => onEditionChange('student')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                edition === 'student'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" /> 學生版
            </button>
            <button
              type="button"
              onClick={() => onEditionChange('teacher')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                edition === 'teacher'
                  ? 'bg-amber-500 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="h-3.5 w-3.5" /> 教師版
            </button>
          </div>
        </div>

        {/* Slash Command Palette */}
        {slashOpen && (
          <div className="border-b border-indigo-100 bg-indigo-50/40 p-3">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-indigo-800">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5" /> 選擇要插入的教材積木
                {slashQuery ? `（篩選：${slashQuery}）` : ''}
              </span>
              <button
                type="button"
                onClick={() => setSlashOpen(false)}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                關閉
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
              {filteredSlash.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => runSlashItem(item)}
                  className="flex flex-col items-start rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-indigo-400 hover:bg-indigo-50/50 cursor-pointer"
                >
                  <span className="text-xs font-semibold text-slate-800">{item.label}</span>
                  <span className="text-[11px] text-slate-500 line-clamp-1">{item.desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Editor Body */}
        <div className="min-h-[60vh] p-6 sm:px-10">
          <EditorContent
            editor={editor}
            className="prose prose-slate max-w-none focus:outline-none [&_.ProseMirror]:min-h-[52vh] [&_.ProseMirror]:outline-none [&_.ProseMirror_table]:border-collapse [&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-slate-300 [&_.ProseMirror_td]:p-2 [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-slate-300 [&_.ProseMirror_th]:bg-slate-100 [&_.ProseMirror_th]:p-2"
          />
        </div>
      </div>
    </EditorContext.Provider>
  );
}

// Re-export icons/helpers if needed by host
export { BookOpenCheck, Columns2, FileSpreadsheet };
export type { Editor };
