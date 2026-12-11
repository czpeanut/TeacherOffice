import { useMemo, useRef } from 'react';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import type { ChoiceStyle, DocumentStyleTheme, PageSetup } from '@lectern/model';
import { EditorContext, type EditionMode } from './EditorContext.js';
import { createHandoutExtensions } from './handoutExtensions.js';
import { DOCUMENT_STYLE_THEMES, EXAM_STYLE_THEMES, resolveStyleTheme } from './themePresets.js';
import { EDITOR_CONTENT_CLASS, PageStack, computePageGeometry, usePagedLayout } from './PagedDocument.js';

export interface PagedChapterViewProps {
  /** Top-level ProseMirror JSON nodes of the chapter. */
  content: unknown[];
  pageSetup: PageSetup;
  twoColumns: boolean;
  examMode?: boolean;
  edition: EditionMode;
  choiceStyle: ChoiceStyle;
  styleTheme: DocumentStyleTheme;
  footerLeft?: string;
  pageNumberOffset?: number;
  totalPages?: number;
  scale?: number;
  onPageCount?: (count: number) => void;
}

/**
 * Read-only, print-mode rendering of a chapter through the live editor's own extensions, page
 * geometry and pagination engine: pages are identical to what the teacher sees while editing.
 */
export function PagedChapterView({
  content,
  pageSetup,
  twoColumns,
  examMode = false,
  edition,
  choiceStyle,
  styleTheme,
  footerLeft,
  pageNumberOffset = 0,
  totalPages,
  scale = 1,
  onPageCount,
}: PagedChapterViewProps) {
  const extensions = useMemo(() => createHandoutExtensions(), []);
  const editor = useEditor(
    {
      extensions,
      content: { type: 'doc', content: content as JSONContent[] },
      editable: false,
    },
    [content],
  );
  const contentRef = useRef<HTMLDivElement>(null);
  const geometry = computePageGeometry(pageSetup, twoColumns);
  const theme = resolveStyleTheme(styleTheme);
  const pageCount = usePagedLayout(contentRef, geometry, scale, [edition, theme, editor, examMode], onPageCount);

  return (
    <EditorContext.Provider value={{ edition, choiceStyle, styleTheme: theme, examMode }}>
      <PageStack
        geometry={geometry}
        pageCount={pageCount}
        scale={scale}
        paperClass={(examMode ? EXAM_STYLE_THEMES : DOCUMENT_STYLE_THEMES)[theme].paperClass}
        contentRef={contentRef}
        printMode
        headerText={pageSetup.headerText}
        footerLeft={footerLeft}
        pageNumberOffset={pageNumberOffset}
        totalPages={totalPages}
      >
        {editor && <EditorContent editor={editor} className={EDITOR_CONTENT_CLASS} />}
      </PageStack>
    </EditorContext.Provider>
  );
}
