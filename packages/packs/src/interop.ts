import type { Board, BoardObject, BoardPage, ChapterDoc } from '@lectern/model';

interface GenericNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: GenericNode[];
}

export interface GenerateSlidesOptions {
  /** 是否將觀念框內的詳細內文一併放入簡報（預設 false：僅放觀念標題與例題） */
  includeConceptContent?: boolean;
  /** 是否一併納入隨堂練習題（預設 false） */
  includeExercises?: boolean;
}

export interface ChapterSlideStats {
  conceptCount: number;
  exampleCount: number;
  exerciseCount: number;
}

export function extractPlainText(node: GenericNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'mathInline' || node.type === 'mathBlock') {
    return `$${String(node.attrs?.latex ?? '')}$`;
  }
  if (node.type === 'cloze') {
    return `（${String(node.attrs?.answer ?? '____')}）`;
  }
  if (node.type === 'choices') {
    const items = Array.isArray(node.attrs?.items)
      ? (node.attrs.items as Array<{ label?: string; text?: string }>)
      : [];
    return items.map((it, i) => `(${it.label || String.fromCharCode(65 + i)}) ${it.text ?? ''}`).join('  ');
  }
  if (!Array.isArray(node.content)) return '';
  return node.content.map(extractPlainText).join(node.type === 'paragraph' ? '' : '\n').trim();
}

function extractStemExcludingSolution(node: GenericNode): string {
  if (!Array.isArray(node.content)) return '';
  return node.content
    .filter((child) => child.type !== 'solution' && child.type !== 'answerSpace')
    .map(extractPlainText)
    .filter(Boolean)
    .join('\n')
    .trim();
}

function extractSolutionText(node: GenericNode): string {
  if (!Array.isArray(node.content)) return '';
  const solutions = node.content.filter((child) => child.type === 'solution');
  return solutions
    .map((sol) => {
      const shortAns = sol.attrs?.shortAnswer ? `簡答：${String(sol.attrs.shortAnswer)}\n` : '';
      return `${shortAns}${extractPlainText(sol)}`.trim();
    })
    .filter(Boolean)
    .join('\n')
    .trim();
}

export function inspectChapterSlideStats(chapter: ChapterDoc): ChapterSlideStats {
  const nodes = (chapter.content ?? []) as GenericNode[];
  let conceptCount = 0;
  let exampleCount = 0;
  let exerciseCount = 0;

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node.type === 'subtitleBar') {
      conceptCount += 1;
      const next = nodes[i + 1];
      if (
        next?.type === 'callout' &&
        String(next.attrs?.title ?? '') === String(node.attrs?.subtitle ?? '')
      ) {
        i += 1;
      }
    } else if (node.type === 'callout') {
      conceptCount += 1;
    } else if (node.type === 'example') {
      exampleCount += 1;
    } else if (node.type === 'exercise') {
      exerciseCount += 1;
    }
  }

  return { conceptCount, exampleCount, exerciseCount };
}

export function generateSlidesFromChapter(
  chapter: ChapterDoc,
  options: GenerateSlidesOptions = {},
): Board {
  const { includeConceptContent = false, includeExercises = false } = options;
  const nodes = (chapter.content ?? []) as GenericNode[];

  const titleBar = nodes.find((n) => n.type === 'titleBar');
  const coverTitle = String(titleBar?.attrs?.title || chapter.title || '課堂簡報');
  const coverSubtitle = String(
    titleBar?.attrs?.subtitle ||
      (includeConceptContent ? '觀念重點與例題講解簡報' : '觀念大標與例題講解簡報'),
  );

  const pages: BoardPage[] = [
    {
      id: `slide-cover-${Date.now().toString(36)}`,
      layout: 'title',
      notes: `本章「${coverTitle}」備課簡報封面`,
      infinite: false,
      background: { type: 'blank' },
      objects: [
        {
          id: 'cover-title',
          kind: 'text',
          x: 90,
          y: 180,
          width: 780,
          rotation: 0,
          data: { text: coverTitle, fontSize: 38, bold: true },
        },
        {
          id: 'cover-sub',
          kind: 'text',
          x: 90,
          y: 255,
          width: 780,
          rotation: 0,
          data: { text: coverSubtitle, fontSize: 20 },
        },
      ],
      steps: [],
    },
  ];

  let exampleIdx = 0;
  let exerciseIdx = 0;

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];

    // 1. Concept section header (subtitleBar, optionally paired with following callout)
    if (node.type === 'subtitleBar') {
      const badge = node.attrs?.badge ? `觀念 ${String(node.attrs.badge)}｜` : '';
      const headingText = `${badge}${String(node.attrs?.title || '核心觀念')}`;
      const subText = String(node.attrs?.subtitle || '');

      const next = nodes[i + 1];
      const pairedCallout =
        next?.type === 'callout' &&
        (!subText || String(next.attrs?.title ?? '') === subText)
          ? next
          : undefined;
      if (pairedCallout) {
        i += 1;
      }

      const conceptBody = pairedCallout ? extractPlainText(pairedCallout) : '';
      const objects: BoardObject[] = [
        {
          id: `obj-${i}-concept-title`,
          kind: 'text',
          x: 60,
          y: includeConceptContent && conceptBody ? 48 : 165,
          width: 840,
          rotation: 0,
          data: { text: headingText, fontSize: includeConceptContent ? 28 : 34, bold: true },
        },
      ];

      if (subText) {
        objects.push({
          id: `obj-${i}-concept-sub`,
          kind: 'text',
          x: 60,
          y: includeConceptContent && conceptBody ? 96 : 225,
          width: 840,
          rotation: 0,
          data: { text: subText, fontSize: 20 },
        });
      }

      if (includeConceptContent && conceptBody) {
        objects.push({
          id: `obj-${i}-concept-body`,
          kind: 'text',
          x: 60,
          y: subText ? 142 : 106,
          width: 840,
          rotation: 0,
          data: { text: conceptBody.slice(0, 420), fontSize: 18 },
        });
      }

      pages.push({
        id: `slide-concept-${pages.length}`,
        layout: includeConceptContent && conceptBody ? 'summary' : 'title',
        notes: conceptBody || headingText,
        infinite: false,
        background: { type: 'blank' },
        objects,
        steps: [],
      });
      continue;
    }

    // 2. Standalone Callout (concept / theorem / warning box)
    if (node.type === 'callout') {
      const titleText = String(node.attrs?.title || '重點觀念');
      const bodyText = extractPlainText(node);
      const objects: BoardObject[] = [
        {
          id: `obj-${i}-callout-title`,
          kind: 'text',
          x: 60,
          y: includeConceptContent && bodyText ? 50 : 185,
          width: 840,
          rotation: 0,
          data: { text: titleText, fontSize: includeConceptContent ? 28 : 34, bold: true },
        },
      ];

      if (includeConceptContent && bodyText) {
        objects.push({
          id: `obj-${i}-callout-body`,
          kind: 'text',
          x: 60,
          y: 112,
          width: 840,
          rotation: 0,
          data: { text: bodyText.slice(0, 420), fontSize: 19 },
        });
      }

      pages.push({
        id: `slide-callout-${pages.length}`,
        layout: includeConceptContent && bodyText ? 'summary' : 'title',
        notes: bodyText || titleText,
        infinite: false,
        background: { type: 'blank' },
        objects,
        steps: [],
      });
      continue;
    }

    // 3. Example Problem (always included)
    if (node.type === 'example') {
      exampleIdx += 1;
      const customTitle = String(node.attrs?.title || '').trim();
      const slideTitle = customTitle ? `例題 ${exampleIdx}｜${customTitle}` : `例題 ${exampleIdx}`;
      const stemText = extractStemExcludingSolution(node) || extractPlainText(node);
      const solText = extractSolutionText(node);

      const objects: BoardObject[] = [
        {
          id: `obj-${i}-ex-title`,
          kind: 'text',
          x: 60,
          y: 44,
          width: 840,
          rotation: 0,
          data: { text: slideTitle, fontSize: 26, bold: true },
        },
        {
          id: `obj-${i}-ex-stem`,
          kind: 'text',
          x: 60,
          y: 102,
          width: 840,
          rotation: 0,
          data: { text: stemText.slice(0, 360), fontSize: 20 },
        },
      ];

      pages.push({
        id: `slide-example-${pages.length}`,
        layout: 'summary',
        notes: solText ? `【參考詳解】\n${solText}` : stemText,
        infinite: false,
        background: { type: 'blank' },
        objects,
        steps: [],
      });
      continue;
    }

    // 4. Exercise Problem (optional, off by default)
    if (node.type === 'exercise' && includeExercises) {
      exerciseIdx += 1;
      const stemText = extractStemExcludingSolution(node) || extractPlainText(node);
      const solText = extractSolutionText(node);

      pages.push({
        id: `slide-exercise-${pages.length}`,
        layout: 'summary',
        notes: solText ? `【參考詳解】\n${solText}` : stemText,
        infinite: false,
        background: { type: 'blank' },
        objects: [
          {
            id: `obj-${i}-q-title`,
            kind: 'text',
            x: 60,
            y: 44,
            width: 840,
            rotation: 0,
            data: { text: `隨堂練習 ${exerciseIdx}`, fontSize: 26, bold: true },
          },
          {
            id: `obj-${i}-q-stem`,
            kind: 'text',
            x: 60,
            y: 102,
            width: 840,
            rotation: 0,
            data: { text: stemText.slice(0, 360), fontSize: 20 },
          },
        ],
        steps: [],
      });
    }
  }

  return {
    schemaVersion: 1,
    id: `board-gen-${chapter.id}`,
    title: `${coverTitle} — 備課簡報`,
    aspect: '16:9',
    pages,
  };
}
