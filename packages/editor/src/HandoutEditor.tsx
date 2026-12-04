import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TextStyle from '@tiptap/extension-text-style';
import FontFamily from '@tiptap/extension-font-family';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Image from '@tiptap/extension-image';
import type { ChoiceStyle } from '@lectern/model';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Eye,
  EyeOff,
  FileUp,
  Highlighter,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Printer,
  Redo2,
  Scissors,
  Sigma,
  Sparkles,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { EditorContext, type EditionMode } from './EditorContext.js';
import { FontSizeExtension } from './extensions/FontSize.js';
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
  onImportWordClick?: () => void;
  onPrintClick?: () => void;
  onEditorReady?: (editor: Editor) => void;
}

type RibbonTab = 'home' | 'insert' | 'layout';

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
  onImportWordClick,
  onPrintClick,
  onEditorReady,
}: HandoutEditorProps) {
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('home');
  const [zoom, setZoom] = useState(100);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [wordCount, setWordCount] = useState(0);
  const lastChapterIdRef = useRef(chapterId);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: '像 Word 一樣直接輸入文字，打 $ 插入公式，或輸入 / 插入題型積木…',
      }),
      TextStyle,
      FontFamily,
      FontSizeExtension,
      Color,
      Highlight.configure({ multicolor: true }),
      Underline,
      Subscript,
      Superscript,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Image.configure({ inline: false, allowBase64: true }),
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
  const currentHeading = editor.isActive('heading', { level: 1 })
    ? 'h1'
    : editor.isActive('heading', { level: 2 })
      ? 'h2'
      : editor.isActive('heading', { level: 3 })
        ? 'h3'
        : 'p';

  return (
    <EditorContext.Provider value={{ edition, choiceStyle, onSendToBoard, onSaveToBank }}>
      <div className="flex flex-col overflow-hidden rounded-lg border border-slate-300 bg-white">
        {/* Word-style Ribbon Header (Flat & Large Controls) */}
        <div className="sticky top-0 z-20 border-b border-slate-300 bg-slate-100">
          {/* Ribbon Tabs + Edition Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 pt-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => editor.chain().focus().undo().run()}
                disabled={!editor.can().undo()}
                className="flex h-9 w-9 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                title="復原 (Ctrl+Z)"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().redo().run()}
                disabled={!editor.can().redo()}
                className="flex h-9 w-9 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                title="重做 (Ctrl+Y)"
              >
                <Redo2 className="h-4 w-4" />
              </button>
              <div className="mx-2 h-5 w-px bg-slate-300" />
              {(
                [
                  { id: 'home', label: '常用' },
                  { id: 'insert', label: '插入與積木' },
                  { id: 'layout', label: '版面與檔案' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRibbonTab(t.id)}
                  className={`border-b-2 px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                    ribbonTab === t.id
                      ? 'border-indigo-600 text-indigo-700 bg-indigo-50 rounded-t-md'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="mb-1.5 flex items-center gap-2">
              <div className="flex items-center rounded-md border border-slate-300 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => onEditionChange('student')}
                  className={`inline-flex h-8 items-center gap-1.5 rounded px-3 text-sm font-medium cursor-pointer ${
                    edition === 'student' ? 'bg-slate-900 text-white' : 'text-slate-700'
                  }`}
                >
                  <EyeOff className="h-4 w-4" /> 學生版
                </button>
                <button
                  type="button"
                  onClick={() => onEditionChange('teacher')}
                  className={`inline-flex h-8 items-center gap-1.5 rounded px-3 text-sm font-medium cursor-pointer ${
                    edition === 'teacher' ? 'bg-amber-500 text-white' : 'text-slate-700'
                  }`}
                >
                  <Eye className="h-4 w-4" /> 教師版
                </button>
              </div>
            </div>
          </div>

          {/* Ribbon Body */}
          <div className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 text-sm">
            {ribbonTab === 'home' && (
              <>
                {/* Style / Heading */}
                <select
                  value={currentHeading}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === 'p') editor.chain().focus().setParagraph().run();
                    else editor.chain().focus().toggleHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run();
                  }}
                  className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
                  title="段落樣式"
                >
                  <option value="p">內文</option>
                  <option value="h1">標題 1（大標題）</option>
                  <option value="h2">標題 2（節標題）</option>
                  <option value="h3">標題 3（小標題）</option>
                </select>

                {/* Font Family */}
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

                {/* Font Size */}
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

                {/* Basic Formatting */}
                <div className="flex items-center gap-1 rounded-md border border-slate-300 bg-white p-1">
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
                    title="清除所有文字格式"
                  >
                    <Eraser className="h-4 w-4" />
                  </button>
                </div>

                {/* Text Color & Highlight */}
                <div className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1">
                  <span className="text-xs font-bold text-slate-600">字色</span>
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => editor.chain().focus().setColor(c).run()}
                      className="h-6 w-6 rounded-full border border-slate-300 cursor-pointer hover:scale-110"
                      style={{ backgroundColor: c }}
                      title={`文字顏色 ${c}`}
                    />
                  ))}
                  <input
                    type="color"
                    onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                    className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
                    title="自訂文字顏色"
                  />
                </div>

                <div className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1">
                  <Highlighter className="h-4 w-4 text-slate-600" />
                  {HIGHLIGHT_COLORS.map((h) => (
                    <button
                      key={h.value}
                      type="button"
                      onClick={() => editor.chain().focus().toggleHighlight({ color: h.value }).run()}
                      className="h-6 w-6 rounded border border-slate-300 cursor-pointer"
                      style={{ backgroundColor: h.value }}
                      title={`螢光標記：${h.label}`}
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

                {/* Alignment & Lists */}
                <div className="flex items-center gap-1 rounded-md border border-slate-300 bg-white p-1">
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
                </div>
              </>
            )}

            {ribbonTab === 'insert' && (
              <>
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
                  onClick={() =>
                    editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
                >
                  <TableIcon className="h-4 w-4 text-indigo-600" /> 表格 3×3
                </button>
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
                <button
                  type="button"
                  onClick={() =>
                    editor.chain().focus().insertContent({ type: 'mathInline', attrs: { latex: '' } }).run()
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
                >
                  <Sigma className="h-4 w-4 text-indigo-600" /> 行內公式
                </button>
                <div className="h-5 w-px bg-slate-300" />
                {SLASH_COMMANDS.slice(0, 9).map((cmd) => (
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
                  更多積木 (/)
                </button>
              </>
            )}

            {ribbonTab === 'layout' && (
              <>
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
                    <Scissors className="h-4 w-4" /> 從游標處分割成新章節
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => editor.chain().focus().insertContent({ type: 'pageBreak' }).run()}
                  className="h-9 rounded-md border border-slate-300 bg-white px-3.5 text-sm hover:bg-slate-50 cursor-pointer"
                >
                  插入分頁符號
                </button>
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

        {/* Word-style A4 Paper Desk (Flat) */}
        <div className="overflow-auto bg-slate-200 p-4 sm:p-8">
          <div
            className="mx-auto min-h-[900px] max-w-[820px] origin-top border border-slate-300 bg-white px-8 py-10 sm:px-14 sm:py-12 transition-transform"
            style={{ transform: `scale(${zoom / 100})` }}
          >
            <EditorContent
              editor={editor}
              className="prose prose-slate max-w-none focus:outline-none [&_.ProseMirror]:min-h-[780px] [&_.ProseMirror]:outline-none [&_.ProseMirror_table]:border-collapse [&_.ProseMirror_table]:w-full [&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-slate-400 [&_.ProseMirror_td]:p-2 [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-slate-400 [&_.ProseMirror_th]:bg-slate-100 [&_.ProseMirror_th]:p-2 [&_.ProseMirror_img]:max-w-full [&_.ProseMirror_img]:rounded"
            />
          </div>
        </div>

        {/* Word-style Bottom Status Bar */}
        <div className="flex items-center justify-between border-t border-slate-300 bg-slate-100 px-4 py-1.5 text-xs text-slate-700">
          <div className="flex items-center gap-4">
            <span>字數：{wordCount} 字</span>
            <span>目前檢視：{edition === 'teacher' ? '教師版（含答案與詳解）' : '學生版'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(70, z - 10))}
              className="rounded p-1 hover:bg-slate-200 cursor-pointer"
              title="縮小"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="w-12 text-center font-semibold">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(150, z + 10))}
              className="rounded p-1 hover:bg-slate-200 cursor-pointer"
              title="放大"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </EditorContext.Provider>
  );
}

export type { Editor };
