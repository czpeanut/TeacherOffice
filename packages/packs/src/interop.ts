import type { Board, BoardObject, BoardPage, ChapterDoc } from '@lectern/model';
import { looksLikeMermaidFlowchart, mermaidToSvg } from '@lectern/math';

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
  /** 是否將詳解逐行放入解題區並建立「逐步出現」步驟（預設 true） */
  revealSolutionSteps?: boolean;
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

const ALIGN_ENV =
  /^\\begin\{(aligned|align\*?|gathered|gather\*?|split|eqnarray\*?)\}([\s\S]*)\\end\{\1\}$/;

/** 將 aligned/gathered 等多列公式拆成逐列公式；其他公式原樣回傳。 */
export function splitDisplayMathRows(latex: string): string[] {
  const trimmed = latex.trim();
  const match = ALIGN_ENV.exec(trimmed);
  if (!match) return [trimmed];
  const rows: string[] = [];
  let depth = 0;
  let current = '';
  const body = match[2];
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;
    if (ch === '\\' && body[i + 1] === '\\' && depth === 0) {
      rows.push(current);
      current = '';
      i += 1;
      continue;
    }
    current += ch;
  }
  rows.push(current);
  return rows.map((row) => row.replace(/(^|[^\\])&/g, '$1').trim()).filter(Boolean);
}

/** 依詳解的區塊結構切成逐行內容（段落、公式列、清單項各為一行）。 */
export function extractSolutionLines(node: GenericNode): string[] {
  if (!Array.isArray(node.content)) return [];
  const lines: string[] = [];
  const visit = (child: GenericNode) => {
    if (child.type === 'mathBlock') {
      for (const row of splitDisplayMathRows(String(child.attrs?.latex ?? ''))) {
        lines.push(`$${row}$`);
      }
      return;
    }
    if (child.type === 'bulletList' || child.type === 'orderedList' || child.type === 'listItem') {
      for (const inner of child.content ?? []) visit(inner);
      return;
    }
    for (const part of extractPlainText(child).split('\n')) {
      if (part.trim()) lines.push(part.trim());
    }
  };
  for (const sol of node.content.filter((child) => child.type === 'solution')) {
    for (const child of sol.content ?? []) visit(child);
    const shortAns = String(sol.attrs?.shortAnswer ?? '').trim();
    if (shortAns) lines.push(`答：${shortAns}`);
  }
  return lines;
}

/** 解題區最多切成的步數；超過時相鄰行合併為同一步。 */
const MAX_SOLUTION_STEPS = 8;

function groupSolutionLines(lines: string[]): string[][] {
  if (lines.length <= MAX_SOLUTION_STEPS) return lines.map((line) => [line]);
  const perGroup = Math.ceil(lines.length / MAX_SOLUTION_STEPS);
  const groups: string[][] = [];
  for (let i = 0; i < lines.length; i += perGroup) groups.push(lines.slice(i, i + perGroup));
  return groups;
}

function makeRect(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opts: { fill?: string; color?: string; strokeWidth?: number; dashed?: boolean } = {},
): BoardObject {
  return {
    id,
    kind: 'shape',
    x,
    y,
    width,
    rotation: 0,
    data: {
      kind: 'rect',
      x,
      y,
      width,
      height,
      fill: opts.fill ?? 'none',
      color: opts.color ?? '#cbd5e1',
      strokeWidth: opts.strokeWidth ?? 0,
      dashed: opts.dashed ?? false,
    },
  };
}

function makeText(
  id: string,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opts: { fontSize?: number; bold?: boolean; color?: string; align?: 'left' | 'center' | 'right' } = {},
): BoardObject {
  return {
    id,
    kind: 'text',
    x,
    y,
    width,
    rotation: 0,
    data: {
      text,
      height,
      fontSize: opts.fontSize ?? 20,
      bold: opts.bold ?? false,
      color: opts.color ?? '#0f172a',
      align: opts.align ?? 'left',
    },
  };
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
  const {
    includeConceptContent = false,
    includeExercises = false,
    revealSolutionSteps = true,
  } = options;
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
        makeRect('cover-stripe', 0, 0, 22, 540, { fill: '#12766e' }),
        makeRect('cover-topbar', 22, 0, 938, 6, { fill: '#0d4b46' }),
        makeRect('cover-badge-box', 72, 128, 126, 30, {
          fill: '#effaf9',
          color: '#12766e',
          strokeWidth: 1.5,
        }),
        makeText('cover-badge', '課堂教學簡報', 72, 132, 126, 26, {
          fontSize: 14,
          bold: true,
          color: '#12766e',
          align: 'center',
        }),
        makeText('cover-title', coverTitle, 72, 182, 816, 110, {
          fontSize: 36,
          bold: true,
          color: '#0f172a',
        }),
        makeText('cover-sub', coverSubtitle, 72, 294, 816, 70, {
          fontSize: 20,
          color: '#475569',
        }),
        makeRect('cover-rule', 72, 464, 816, 2, { fill: '#cbd5e1' }),
        makeText('cover-footer', '課頁 PageOut｜依講義元件自動轉換', 72, 478, 460, 28, {
          fontSize: 13,
          color: '#64748b',
        }),
      ],
      steps: [],
    },
  ];

  let exampleIdx = 0;
  let exerciseIdx = 0;

  const buildConceptSlide = (
    keyPrefix: string,
    titleText: string,
    subText: string,
    bodyText: string,
  ) => {
    const showBody = includeConceptContent && Boolean(bodyText);
    const objects: BoardObject[] = [
      makeRect(`${keyPrefix}-topbar`, 0, 0, 960, 8, { fill: '#12766e' }),
      makeRect(`${keyPrefix}-accent`, 44, 30, 7, showBody ? 56 : 74, { fill: '#12766e' }),
      makeRect(`${keyPrefix}-tagbox`, 62, 30, 82, 24, {
        fill: '#effaf9',
        color: '#12766e',
        strokeWidth: 1,
      }),
      makeText(`${keyPrefix}-tag`, '觀念焦點', 62, 33, 82, 22, {
        fontSize: 12,
        bold: true,
        color: '#12766e',
        align: 'center',
      }),
      makeText(`${keyPrefix}-title`, titleText, 154, 26, 762, 48, {
        fontSize: 26,
        bold: true,
        color: '#0f172a',
      }),
    ];

    if (subText) {
      objects.push(
        makeText(`${keyPrefix}-sub`, subText, 62, 68, 854, 32, {
          fontSize: 16,
          bold: true,
          color: '#12766e',
        }),
      );
    }

    if (showBody) {
      const cardY = subText ? 108 : 92;
      const cardH = 512 - cardY;
      objects.push(
        makeRect(`${keyPrefix}-card`, 44, cardY, 872, cardH, {
          fill: '#f8fafc',
          color: '#94a3b8',
          strokeWidth: 1.5,
        }),
      );
      if (looksLikeMermaidFlowchart(bodyText)) {
        const svg = mermaidToSvg(bodyText);
        objects.push({
          id: `${keyPrefix}-svg`,
          kind: 'image',
          x: 56,
          y: cardY + 10,
          width: 848,
          rotation: 0,
          data: {
            src: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
            height: cardH - 20,
          },
        });
      } else {
        objects.push(
          makeText(`${keyPrefix}-body`, bodyText.slice(0, 520), 64, cardY + 14, 832, cardH - 28, {
            fontSize: 18,
            color: '#1e293b',
          }),
        );
      }
    } else {
      const boardY = subText ? 122 : 114;
      const boardH = 512 - boardY;
      objects.push(
        makeRect(`${keyPrefix}-board`, 44, boardY, 872, boardH, {
          fill: '#f8fafc',
          color: '#cbd5e1',
          strokeWidth: 1.5,
          dashed: true,
        }),
        makeText(
          `${keyPrefix}-hint`,
          '板書講解區（可直接於白板書寫推導與重點）',
          62,
          boardY + 14,
          440,
          28,
          { fontSize: 13, color: '#94a3b8' },
        ),
      );
    }

    pages.push({
      id: `slide-${keyPrefix}-${pages.length}`,
      layout: showBody ? 'summary' : 'title',
      notes: bodyText || titleText,
      infinite: false,
      background: { type: 'blank' },
      objects,
      steps: [],
    });
  };

  const buildProblemSlide = (
    keyPrefix: string,
    badgeLabel: string,
    titleText: string,
    stemText: string,
    solText: string,
    isExample: boolean,
    solLines: string[],
  ) => {
    const badgeColor = isExample ? '#12766e' : '#334155';
    const objects: BoardObject[] = [
      makeRect(`${keyPrefix}-topbar`, 0, 0, 960, 8, { fill: '#0f172a' }),
      makeRect(`${keyPrefix}-badgebox`, 44, 26, 94, 30, { fill: badgeColor }),
      makeText(`${keyPrefix}-badge`, badgeLabel, 44, 30, 94, 26, {
        fontSize: 15,
        bold: true,
        color: '#ffffff',
        align: 'center',
      }),
      makeText(`${keyPrefix}-title`, titleText, 148, 24, 768, 42, {
        fontSize: 22,
        bold: true,
        color: '#0f172a',
      }),
      makeRect(`${keyPrefix}-stemcard`, 44, 74, 872, 168, {
        fill: '#ffffff',
        color: '#cbd5e1',
        strokeWidth: 1.5,
      }),
      makeText(`${keyPrefix}-stem`, stemText.slice(0, 420), 62, 86, 836, 148, {
        fontSize: 18,
        color: '#0f172a',
      }),
      makeRect(`${keyPrefix}-workarea`, 44, 254, 872, 256, {
        fill: '#f8fafc',
        color: '#cbd5e1',
        strokeWidth: 1.5,
        dashed: true,
      }),
    ];

    const steps: BoardPage['steps'] = [];
    const groups = revealSolutionSteps ? groupSolutionLines(solLines) : [];
    if (groups.length > 0) {
      objects.push(
        makeText(`${keyPrefix}-workhint`, '詳解（按下一步逐行出現）', 62, 262, 300, 22, {
          fontSize: 12,
          color: '#94a3b8',
        }),
      );
      const top = 286;
      const totalLines = groups.reduce((sum, g) => sum + g.length, 0);
      const lineH = Math.min(34, (504 - top) / totalLines);
      const fontSize = Math.max(12, Math.min(18, Math.floor(lineH * 0.56)));
      let y = top;
      groups.forEach((group, idx) => {
        const id = `${keyPrefix}-sol-${idx + 1}`;
        const h = lineH * group.length;
        objects.push(makeText(id, group.join('\n'), 62, y, 836, h, { fontSize, color: '#0f172a' }));
        steps.push({ id: `${keyPrefix}-step-${idx + 1}`, actions: [{ objectId: id, kind: 'appear' }] });
        y += h;
      });
    } else {
      objects.push(
        makeText(`${keyPrefix}-workhint`, '解題板書區', 62, 266, 200, 26, {
          fontSize: 12,
          color: '#94a3b8',
        }),
      );
    }

    pages.push({
      id: `slide-${keyPrefix}-${pages.length}`,
      layout: 'summary',
      notes: solText ? `【參考詳解】\n${solText}` : stemText,
      infinite: false,
      background: { type: 'blank' },
      objects,
      steps,
    });
  };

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
      buildConceptSlide(`concept-${i}`, headingText, subText, conceptBody);
      continue;
    }

    // 2. Standalone Callout (concept / theorem / warning box)
    if (node.type === 'callout') {
      const titleText = String(node.attrs?.title || '重點觀念');
      const bodyText = extractPlainText(node);
      buildConceptSlide(`callout-${i}`, titleText, '', bodyText);
      continue;
    }

    // 3. Example Problem (always included)
    if (node.type === 'example') {
      exampleIdx += 1;
      const customTitle = String(node.attrs?.title || '').trim();
      const slideTitle = customTitle || '課堂例題演練';
      const stemText = extractStemExcludingSolution(node) || extractPlainText(node);
      const solText = extractSolutionText(node);
      buildProblemSlide(
        `example-${i}`,
        `例題 ${exampleIdx}`,
        slideTitle,
        stemText,
        solText,
        true,
        extractSolutionLines(node),
      );
      continue;
    }

    // 4. Exercise Problem (optional, off by default)
    if (node.type === 'exercise' && includeExercises) {
      exerciseIdx += 1;
      const stemText = extractStemExcludingSolution(node) || extractPlainText(node);
      const solText = extractSolutionText(node);
      buildProblemSlide(
        `exercise-${i}`,
        `練習 ${exerciseIdx}`,
        `隨堂練習 ${exerciseIdx}`,
        stemText,
        solText,
        false,
        extractSolutionLines(node),
      );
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
