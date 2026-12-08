import type { ChapterDoc } from '@lectern/model';
import { parseStemWithInlineMath } from './oleqsClient.js';

export interface TextbookSectionRef {
  id: string;
  section_code: string;
  section_title: string;
  module_path: string;
  status?: string;
}

export interface TextbookUnit {
  unit_code: string;
  unit_title: string;
  semester: string;
  sections: TextbookSectionRef[];
}

export interface TextbookSubject {
  subject: string;
  subject_name: string;
  units: TextbookUnit[];
}

export interface TextbookGrade {
  grade: number;
  stage: 'junior_high' | 'senior_high';
  label: string;
  subjects: TextbookSubject[];
}

export interface TextbookExtensionRef {
  id: string;
  title?: string;
  module_path: string;
  parent_section_id?: string;
}

export interface TextbookIndex {
  curriculum_version: string;
  grades: TextbookGrade[];
  extensions?: TextbookExtensionRef[];
}

export interface TextbookTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface TextbookVisual {
  visual_id?: string;
  kind: 'svg' | 'mermaid' | 'image_file' | 'timeline';
  caption: string;
  code?: string;
  asset_path?: string;
  alt_text?: string;
  events?: Array<{ date: string; title: string; description?: string }>;
}

export interface TextbookWorkedExample {
  example_id: string;
  title: string;
  problem_md: string;
  hint_md?: string;
  solution_md: string;
  visual?: TextbookVisual;
}

export interface TextbookConcept {
  concept_id: string;
  title: string;
  highlight_box?: {
    label?: string;
    content_md: string;
  };
  markdown_content: string;
  tables?: TextbookTable[];
  visuals?: TextbookVisual[];
  common_mistakes?: Array<{ myth: string; correction: string }>;
  worked_examples?: TextbookWorkedExample[];
}

export interface TextbookExercise {
  exercise_id: string;
  type: 'single_choice' | 'multi_choice' | 'fill_in' | 'calculation' | 'short_answer';
  level: 'basic' | 'intermediate' | 'advanced';
  question_md: string;
  options?: string[];
  answer: string;
  explanation_md: string;
}

export interface TextbookModule {
  id: string;
  version: string;
  meta: {
    stage: 'junior_high' | 'senior_high';
    grade: number;
    semester: string;
    subject: string;
    subject_name?: string;
    unit_code?: string;
    unit_title: string;
    section_code?: string;
    section_title: string;
    module_type: 'core' | 'extension' | 'review';
    parent_section_id?: string | null;
    difficulty?: number;
    tags?: string[];
  };
  learning_objectives?: string[];
  concepts: TextbookConcept[];
  exercises: TextbookExercise[];
  extensions?: string[];
}

export async function fetchTextbookIndex(
  baseUrl = './textbook-modules',
): Promise<TextbookIndex> {
  const res = await fetch(`${baseUrl}/curriculum/index.json`);
  if (!res.ok) {
    throw new Error(`無法載入課綱模組索引：HTTP ${res.status}`);
  }
  return (await res.json()) as TextbookIndex;
}

export async function fetchTextbookModule(
  modulePath: string,
  baseUrl = './textbook-modules',
): Promise<TextbookModule> {
  const cleanPath = modulePath.replace(/^\/+/, '');
  const res = await fetch(`${baseUrl}/${cleanPath}`);
  if (!res.ok) {
    throw new Error(`無法載入教材模組 (${cleanPath})：HTTP ${res.status}`);
  }
  return (await res.json()) as TextbookModule;
}

function parseRichInline(text: string): Array<Record<string, unknown>> {
  // Strip simple markdown bold markers while keeping inline math $...$
  const cleaned = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  return parseStemWithInlineMath(cleaned);
}

function markdownToParagraphNodes(md: string): Array<Record<string, unknown>> {
  const lines = md
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  const nodes: Array<Record<string, unknown>> = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) {
      nodes.push({
        type: 'mathBlock',
        attrs: { latex: trimmed.slice(2, -2).trim(), chemistry: false, numbered: false },
      });
    } else {
      const cleanLine = trimmed.replace(/^>\s*/, '');
      nodes.push({
        type: 'paragraph',
        content: parseRichInline(cleanLine),
      });
    }
  }
  return nodes.length > 0 ? nodes : [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }];
}

function makeTable(headers: string[], rows: string[][]): Record<string, unknown> {
  return {
    type: 'table',
    content: [
      {
        type: 'tableRow',
        content: headers.map((h) => ({
          type: 'tableHeader',
          content: [{ type: 'paragraph', content: parseRichInline(h) }],
        })),
      },
      ...rows.map((row) => ({
        type: 'tableRow',
        content: row.map((cell) => ({
          type: 'tableCell',
          content: [{ type: 'paragraph', content: parseRichInline(cell) }],
        })),
      })),
    ],
  };
}

function visualToNodes(
  vis: TextbookVisual,
  baseUrl: string,
): Array<Record<string, unknown>> {
  if (vis.kind === 'svg' && vis.code) {
    return [
      {
        type: 'figure',
        attrs: {
          kind: 'svg',
          widthPercent: 65,
          caption: vis.caption,
          svgMarkup: vis.code,
        },
      },
    ];
  }
  if (vis.kind === 'image_file' && vis.asset_path) {
    const cleanAsset = vis.asset_path.replace(/^\/+/, '');
    return [
      {
        type: 'figure',
        attrs: {
          kind: 'image',
          widthPercent: 65,
          caption: vis.caption,
          imageDataUrl: `${baseUrl}/${cleanAsset}`,
        },
      },
    ];
  }
  if (vis.kind === 'timeline' && Array.isArray(vis.events) && vis.events.length > 0) {
    return [
      makeTable(
        ['時間 / 階段', '重要事件', '說明'],
        vis.events.map((ev) => [ev.date, ev.title, ev.description ?? '']),
      ),
    ];
  }
  if (vis.kind === 'mermaid' && vis.code) {
    return [
      {
        type: 'callout',
        attrs: { variant: 'keypoint', title: vis.caption || '概念流程圖' },
        content: vis.code
          .split(/\r?\n/)
          .filter((l) => l.trim() && !l.trim().startsWith('graph ') && !l.trim().startsWith('flowchart '))
          .slice(0, 8)
          .map((l) => ({
            type: 'paragraph',
            content: [{ type: 'text', text: l.trim() }],
          })),
      },
    ];
  }
  return [];
}

export function modularTextbookToChapterContent(
  mod: TextbookModule,
  baseUrl = './textbook-modules',
): ChapterDoc['content'] {
  const stageText = mod.meta.stage === 'junior_high' ? '國中' : '高中';
  const subjectText = mod.meta.subject_name || mod.meta.subject;
  const blocks: Array<Record<string, unknown>> = [
    {
      type: 'titleBar',
      attrs: {
        unitLabel: `${mod.meta.grade}年級${mod.meta.semester}`,
        title: `${mod.meta.section_code ? `${mod.meta.section_code} ` : ''}${mod.meta.section_title}`,
        subtitle: `${stageText}${subjectText}｜${mod.meta.unit_title}`,
      },
    },
  ];

  mod.concepts.forEach((concept, idx) => {
    blocks.push({
      type: 'subtitleBar',
      attrs: {
        tag: String(idx + 1),
        title: concept.title,
        note: concept.highlight_box?.label ?? '核心觀念',
      },
    });

    const boxParagraphs: Array<Record<string, unknown>> = [];
    if (concept.highlight_box?.content_md) {
      boxParagraphs.push(
        ...markdownToParagraphNodes(concept.highlight_box.content_md).filter(
          (n) => n.type === 'paragraph',
        ),
      );
    }
    if (concept.markdown_content) {
      boxParagraphs.push(
        ...markdownToParagraphNodes(concept.markdown_content).filter(
          (n) => n.type === 'paragraph',
        ),
      );
    }

    blocks.push({
      type: 'callout',
      attrs: {
        variant: 'concept',
        title: concept.highlight_box?.label ?? concept.title,
      },
      content:
        boxParagraphs.length > 0
          ? boxParagraphs
          : [{ type: 'paragraph', content: [{ type: 'text', text: concept.title }] }],
    });

    for (const vis of concept.visuals ?? []) {
      blocks.push(...visualToNodes(vis, baseUrl));
    }

    for (const tbl of concept.tables ?? []) {
      blocks.push(makeTable(tbl.headers, tbl.rows));
    }

    if (concept.common_mistakes && concept.common_mistakes.length > 0) {
      blocks.push({
        type: 'callout',
        attrs: { variant: 'warning', title: '常見易錯點與迷思破解' },
        content: concept.common_mistakes.flatMap((m) => [
          {
            type: 'paragraph',
            content: parseRichInline(`迷思：${m.myth}`),
          },
          {
            type: 'paragraph',
            content: parseRichInline(`正解：${m.correction}`),
          },
        ]),
      });
    }

    for (const ex of concept.worked_examples ?? []) {
      const exampleContent: Array<Record<string, unknown>> = [
        ...markdownToParagraphNodes(ex.problem_md),
      ];
      if (ex.visual) {
        exampleContent.push(...visualToNodes(ex.visual, baseUrl));
      }
      exampleContent.push({
        type: 'solution',
        attrs: {
          teacherOnly: true,
          shortAnswer: ex.hint_md ? ex.hint_md.slice(0, 40) : '',
        },
        content: markdownToParagraphNodes(ex.solution_md),
      });

      blocks.push({
        type: 'example',
        attrs: {
          id: `${mod.id}-${ex.example_id}`,
          title: ex.title,
        },
        content: exampleContent,
      });
    }
  });

  if (mod.exercises.length > 0) {
    blocks.push({
      type: 'subtitleBar',
      attrs: {
        tag: '練',
        title: '精選基礎與進階習題',
        note: `共 ${mod.exercises.length} 題`,
      },
    });

    for (const ex of mod.exercises) {
      const exContent: Array<Record<string, unknown>> = [
        ...markdownToParagraphNodes(ex.question_md),
      ];

      if (
        (ex.type === 'single_choice' || ex.type === 'multi_choice') &&
        Array.isArray(ex.options) &&
        ex.options.length > 0
      ) {
        const answerUpper = (ex.answer ?? '').toUpperCase();
        exContent.push({
          type: 'choices',
          attrs: {
            multiple: ex.type === 'multi_choice',
            columns: ex.options.every((o) => o.length <= 16) ? 4 : 2,
            items: ex.options.map((opt, idx) => {
              const letter = String.fromCharCode(65 + idx);
              const cleanText = opt.replace(/^\([A-Za-z0-9]+\)\s*/, '');
              return {
                id: letter.toLowerCase(),
                text: cleanText,
                isCorrect: answerUpper.includes(letter),
              };
            }),
          },
        });
      } else {
        exContent.push({
          type: 'answerSpace',
          attrs: { mode: 'lines', amount: 3 },
        });
      }

      exContent.push({
        type: 'solution',
        attrs: {
          teacherOnly: true,
          shortAnswer: ex.answer,
        },
        content: markdownToParagraphNodes(ex.explanation_md || `參考答案：${ex.answer}`),
      });

      blocks.push({
        type: 'exercise',
        attrs: {
          id: `${mod.id}-${ex.exercise_id}`,
          points: 5,
        },
        content: exContent,
      });
    }
  }

  return blocks as unknown as ChapterDoc['content'];
}
