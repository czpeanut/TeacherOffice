import type { Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Table, { TableView } from '@tiptap/extension-table';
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
import type { QuestionPickerOpenRequest } from './EditorContext.js';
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
import { GeoGraphExtension } from './extensions/GeoGraphNode.js';

export class PaginatedTableView extends TableView {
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

/**
 * Tables always render through the same TableView (div.tableWrapper > table) — also in read-only
 * editors, where TipTap would otherwise skip the view — so editor and print preview share one DOM.
 */
const PagedTable = Table.extend({
  addNodeView() {
    const cellMinWidth = this.options.cellMinWidth;
    return ({ node }) => new PaginatedTableView(node, cellMinWidth) as never;
  },
});

export interface HandoutExtensionOptions {
  getOnOpenQuestionPicker?: () => ((req?: QuestionPickerOpenRequest) => void) | undefined;
}

/** The one extension list used by the live editor and the read-only print renderer. */
export function createHandoutExtensions(options: HandoutExtensionOptions = {}): Extensions {
  return [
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
    PagedTable.configure({ resizable: true, View: PaginatedTableView }),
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
    GeoGraphExtension,
    PageBreakExtension,
    BlockGapHelperExtension.configure({
      getOnOpenQuestionPicker: options.getOnOpenQuestionPicker,
    }),
  ];
}
