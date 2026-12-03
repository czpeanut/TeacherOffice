import type { Board, BoardObject, BoardPage, ChapterDoc } from '@lectern/model';

interface GenericNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: GenericNode[];
}

export function extractPlainText(node: GenericNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'mathInline' || node.type === 'mathBlock') {
    return `$${String(node.attrs?.latex ?? '')}$`;
  }
  if (node.type === 'cloze') {
    return `（${String(node.attrs?.answer ?? '____')}）`;
  }
  if (!Array.isArray(node.content)) return '';
  return node.content.map(extractPlainText).join(node.type === 'paragraph' ? '' : '\n').trim();
}

export function generateSlidesFromChapter(chapter: ChapterDoc): Board {
  const pages: BoardPage[] = [
    {
      id: `slide-cover-${Date.now().toString(36)}`,
      layout: 'title',
      notes: `本章「${chapter.title}」備課簡報封面`,
      infinite: false,
      background: { type: 'blank' },
      objects: [
        {
          id: 'cover-title',
          kind: 'text',
          x: 100,
          y: 190,
          width: 760,
          rotation: 0,
          data: { text: chapter.title, fontSize: 40, bold: true },
        },
        {
          id: 'cover-sub',
          kind: 'text',
          x: 100,
          y: 260,
          width: 760,
          rotation: 0,
          data: { text: '由教材講義一鍵生成', fontSize: 20 },
        },
      ],
      steps: [],
    },
  ];

  const nodes = (chapter.content ?? []) as GenericNode[];
  nodes.forEach((node, idx) => {
    if (
      node.type === 'section' ||
      node.type === 'heading' ||
      node.type === 'callout' ||
      node.type === 'example' ||
      node.type === 'exercise' ||
      node.type === 'questionGroup'
    ) {
      const text = extractPlainText(node) || `${node.type} #${idx + 1}`;
      const objects: BoardObject[] = [
        {
          id: `obj-${idx}-title`,
          kind: 'text',
          x: 60,
          y: 50,
          width: 840,
          rotation: 0,
          data: {
            text:
              node.type === 'example'
                ? '例題演練'
                : node.type === 'exercise'
                  ? '隨堂練習'
                  : node.type === 'callout'
                    ? String(node.attrs?.title || '重點整理')
                    : '課程內容',
            fontSize: 28,
            bold: true,
          },
        },
        {
          id: `obj-${idx}-body`,
          kind: 'text',
          x: 60,
          y: 120,
          width: 840,
          rotation: 0,
          data: { text: text.slice(0, 260), fontSize: 20 },
        },
      ];

      pages.push({
        id: `slide-${idx + 1}`,
        layout: 'summary',
        notes: text,
        infinite: false,
        background: { type: 'blank' },
        objects,
        steps: [],
      });
    }
  });

  return {
    schemaVersion: 1,
    id: `board-gen-${chapter.id}`,
    title: `${chapter.title} — 備課簡報`,
    aspect: '16:9',
    pages,
  };
}
