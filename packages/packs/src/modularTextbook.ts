import type { ChapterDoc } from '@lectern/model';
import { parseStemWithInlineMath } from './oleqsClient.js';
import { mermaidToSvg } from '@lectern/math';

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
  const tokens = text.split(/(\*\*[^*]+\*\*)/g);
  const nodes: Array<Record<string, unknown>> = [];

  for (const token of tokens) {
    if (!token) continue;
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      const inner = token.slice(2, -2);
      const parsed = parseStemWithInlineMath(inner);
      for (const n of parsed) {
        if (n.type === 'text') {
          const existingMarks = Array.isArray(n.marks) ? (n.marks as Array<Record<string, unknown>>) : [];
          nodes.push({
            ...n,
            marks: [...existingMarks, { type: 'bold' }],
          });
        } else {
          nodes.push(n);
        }
      }
    } else {
      nodes.push(...parseStemWithInlineMath(token));
    }
  }

  return nodes.length > 0 ? nodes : [{ type: 'text', text: '' }];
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
      const cleanLine = trimmed.replace(/^>\s*/, '').replace(/^#{1,4}\s+/, '');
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
        type: 'figure',
        attrs: {
          kind: 'svg',
          caption: vis.caption || '概念流程圖',
          svgMarkup: mermaidToSvg(vis.code),
          widthPercent: 90,
        },
      },
    ];
  }
  return [];
}

function textbookExerciseToTipTapExercise(
  modId: string,
  ex: TextbookExercise,
  extraTags?: string[],
): Record<string, unknown> {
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

  return {
    type: 'exercise',
    attrs: {
      id: `${modId}-${ex.exercise_id}`,
      points: 5,
      difficulty: ex.level === 'basic' ? 'easy' : ex.level === 'advanced' ? 'hard' : 'medium',
      tags: extraTags ?? [],
    },
    content: exContent,
  };
}

function textbookExerciseToTipTapExample(
  modId: string,
  ex: TextbookExercise,
  title: string,
): Record<string, unknown> {
  const content: Array<Record<string, unknown>> = [...markdownToParagraphNodes(ex.question_md)];
  if (
    (ex.type === 'single_choice' || ex.type === 'multi_choice') &&
    Array.isArray(ex.options) &&
    ex.options.length > 0
  ) {
    const answerUpper = (ex.answer ?? '').toUpperCase();
    content.push({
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
    content.push({
      type: 'answerSpace',
      attrs: { mode: 'lines', amount: 3 },
    });
  }
  content.push({
    type: 'solution',
    attrs: {
      teacherOnly: true,
      shortAnswer: ex.answer,
    },
    content: markdownToParagraphNodes(ex.explanation_md || `參考答案：${ex.answer}`),
  });

  return {
    type: 'example',
    attrs: {
      id: `${modId}-ex-${ex.exercise_id}`,
      title,
    },
    content,
  };
}

function moduleConceptsAndExamplesToBlocks(
  mod: TextbookModule,
  baseUrl: string,
): Array<Record<string, unknown>> {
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

    const boxContent: Array<Record<string, unknown>> = [];
    if (concept.highlight_box?.content_md) {
      boxContent.push(...markdownToParagraphNodes(concept.highlight_box.content_md));
    }
    if (concept.markdown_content) {
      boxContent.push(...markdownToParagraphNodes(concept.markdown_content));
    }

    blocks.push({
      type: 'callout',
      attrs: {
        variant: 'concept',
        title: concept.highlight_box?.label ?? concept.title,
      },
      content:
        boxContent.length > 0
          ? boxContent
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
          shortAnswer: ex.hint_md ?? '',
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

  return blocks;
}

export function modularTextbookToChapterContent(
  mod: TextbookModule,
  baseUrl = './textbook-modules',
  options?: { basicExercisesOnly?: boolean },
): ChapterDoc['content'] {
  const blocks = moduleConceptsAndExamplesToBlocks(mod, baseUrl);
  const chosenExercises = options?.basicExercisesOnly
    ? (() => {
        const basics = mod.exercises.filter((e) => e.level === 'basic');
        return basics.length > 0 ? basics : mod.exercises.slice(0, 3);
      })()
    : mod.exercises;

  if (chosenExercises.length > 0) {
    blocks.push({
      type: 'subtitleBar',
      attrs: {
        tag: '練',
        title: '精選基礎練習題',
        note: `共 ${chosenExercises.length} 題 · 下方可插入範圍自選題`,
      },
    });

    for (const ex of chosenExercises) {
      blocks.push(
        textbookExerciseToTipTapExercise(mod.id, ex, [mod.meta.section_title]),
      );
    }
  }

  return blocks as unknown as ChapterDoc['content'];
}

export function buildMultiModuleChapterContent(
  modules: TextbookModule[],
  baseUrl = './textbook-modules',
): ChapterDoc['content'] {
  if (modules.length === 0) {
    return [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '' }],
      },
    ] as unknown as ChapterDoc['content'];
  }
  if (modules.length === 1) {
    return modularTextbookToChapterContent(modules[0], baseUrl, {
      basicExercisesOnly: true,
    });
  }

  const blocks: Array<Record<string, unknown>> = [];
  const basicExercises: Array<{ mod: TextbookModule; ex: TextbookExercise }> = [];

  for (const mod of modules) {
    blocks.push(...moduleConceptsAndExamplesToBlocks(mod, baseUrl));
    const basics = mod.exercises.filter((e) => e.level === 'basic');
    const picked = basics.length > 0 ? basics : mod.exercises.slice(0, 2);
    for (const ex of picked) {
      basicExercises.push({ mod, ex });
    }
  }

  if (basicExercises.length > 0) {
    blocks.push({
      type: 'subtitleBar',
      attrs: {
        tag: '練',
        title: '基礎練習題（單元範圍）',
        note: `共 ${basicExercises.length} 題 · 可於下方點擊插入自選題`,
      },
    });
    for (const item of basicExercises) {
      blocks.push(
        textbookExerciseToTipTapExercise(item.mod.id, item.ex, [item.mod.meta.section_title]),
      );
    }
  }

  return blocks as unknown as ChapterDoc['content'];
}

export function buildExamFromModulesContent(
  modules: TextbookModule[],
  examTitle = '段考／隨堂評量卷',
): ChapterDoc['content'] {
  const firstMod = modules[0];
  const subjectLabel = firstMod?.meta.subject_name || firstMod?.meta.subject || '各科';
  const blocks: Array<Record<string, unknown>> = [
    {
      type: 'examHeader',
      attrs: {
        schoolName: '精選評量試卷',
        examTitle,
        subjectLabel,
        showStudentFields: true,
        showScoreBox: true,
        bindingLine: false,
      },
    },
    {
      type: 'subtitleBar',
      attrs: {
        tag: '壹',
        title: '基礎與核心試題',
        note: modules.map((m) => m.meta.section_code || m.meta.section_title).join('、'),
      },
    },
  ];

  for (const mod of modules) {
    const basics = mod.exercises.filter((e) => e.level === 'basic');
    const picked = basics.length > 0 ? basics : mod.exercises.slice(0, 3);
    for (const ex of picked) {
      blocks.push(
        textbookExerciseToTipTapExercise(mod.id, ex, [mod.meta.section_title]),
      );
    }
  }

  return blocks as unknown as ChapterDoc['content'];
}

export type QuestionDifficultyLevel = 'basic' | 'intermediate' | 'advanced';

export interface ScopedPickerQuestion {
  id: string;
  source: 'module-exercise' | 'module-example' | 'oleqs' | 'local';
  sourceLabel: string;
  sectionId: string;
  sectionLabel: string;
  difficulty: QuestionDifficultyLevel;
  knowledgePoints: string[];
  questionTypeLabel: string;
  stemMarkdown: string;
  options?: string[];
  answerLabel?: string;
  exerciseNode: Record<string, unknown>;
  exampleNode: Record<string, unknown>;
}

const GENERIC_TAGS = new Set(['108課綱', '會考核心', '學測核心', '國中', '高中', '核心', '基礎']);

const EXERCISE_TYPE_LABELS: Record<string, string> = {
  single_choice: '單選題',
  multi_choice: '多選題',
  fill_in: '填充題',
  calculation: '計算題',
  short_answer: '問答／非選題',
};

function stripConceptPrefix(title: string): string {
  return title.replace(/^觀念\s*[\d一二三四五六七八九十百]+[：:]\s*/, '').trim();
}

function inferKnowledgePoints(
  text: string,
  concepts: TextbookConcept[],
  specificTags: string[],
  fallbackTitle: string,
  fallbackIndex: number,
): string[] {
  const matched = new Set<string>();
  const lower = text.toLowerCase();

  for (const c of concepts) {
    const cleanTitle = stripConceptPrefix(c.title);
    const keywords = cleanTitle
      .split(/[\s、與及／/()（）:：]+/)
      .filter((w) => w.length >= 2);
    if (keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
      matched.add(cleanTitle);
    }
  }

  for (const tag of specificTags) {
    if (lower.includes(tag.toLowerCase())) {
      matched.add(tag);
    }
  }

  if (matched.size === 0) {
    const conceptFallback =
      concepts[fallbackIndex % Math.max(1, concepts.length)]?.title ?? fallbackTitle;
    if (conceptFallback) matched.add(stripConceptPrefix(conceptFallback));
    if (specificTags[0]) matched.add(specificTags[0]);
  }

  return Array.from(matched);
}

export function extractScopedPickerQuestions(
  modules: TextbookModule[],
  baseUrl = './textbook-modules',
): ScopedPickerQuestion[] {
  const out: ScopedPickerQuestion[] = [];

  for (const mod of modules) {
    const sectionLabel = `${mod.meta.section_code ? `${mod.meta.section_code} ` : ''}${mod.meta.section_title}`;
    const specificTags = (mod.meta.tags ?? []).filter((t) => !GENERIC_TAGS.has(t));
    const hasExplicitAdvanced = mod.exercises.some((e) => e.level === 'advanced');
    let promotedAdvIdx = -1;
    if (!hasExplicitAdvanced && mod.exercises.length > 0) {
      for (let i = mod.exercises.length - 1; i >= 0; i--) {
        const ex = mod.exercises[i];
        if (ex.type === 'calculation' || ex.type === 'short_answer' || ex.level !== 'basic') {
          promotedAdvIdx = i;
          break;
        }
      }
      if (promotedAdvIdx === -1 && mod.exercises.length >= 3) {
        promotedAdvIdx = mod.exercises.length - 1;
      }
    }

    mod.exercises.forEach((ex, idx) => {
      const kps = inferKnowledgePoints(
        `${ex.question_md} ${ex.explanation_md}`,
        mod.concepts,
        specificTags,
        mod.meta.section_title,
        idx,
      );

      let level: QuestionDifficultyLevel =
        ex.level === 'basic' || ex.level === 'intermediate' || ex.level === 'advanced'
          ? ex.level
          : 'basic';
      if (idx === promotedAdvIdx) {
        level = 'advanced';
      }

      out.push({
        id: `${mod.id}:${ex.exercise_id}`,
        source: 'module-exercise',
        sourceLabel: '模組題庫',
        sectionId: mod.id,
        sectionLabel,
        difficulty: level,
        knowledgePoints: kps,
        questionTypeLabel: EXERCISE_TYPE_LABELS[ex.type] ?? '練習題',
        stemMarkdown: ex.question_md,
        options: ex.options,
        answerLabel: ex.answer,
        exerciseNode: textbookExerciseToTipTapExercise(mod.id, ex, kps),
        exampleNode: textbookExerciseToTipTapExample(mod.id, ex, `${sectionLabel}｜經典演練`),
      });
    });

    mod.concepts.forEach((concept, cIdx) => {
      const kpName = stripConceptPrefix(concept.title) || mod.meta.section_title;
      const kps = Array.from(new Set([kpName, ...specificTags.slice(0, 1)].filter(Boolean)));
      for (const wex of concept.worked_examples ?? []) {
        const exampleContent: Array<Record<string, unknown>> = [
          ...markdownToParagraphNodes(wex.problem_md),
        ];
        if (wex.visual) {
          exampleContent.push(...visualToNodes(wex.visual, baseUrl));
        }
        exampleContent.push({
          type: 'solution',
          attrs: {
            teacherOnly: true,
            shortAnswer: wex.hint_md ?? '',
          },
          content: markdownToParagraphNodes(wex.solution_md),
        });

        out.push({
          id: `${mod.id}:wex:${wex.example_id}`,
          source: 'module-example',
          sourceLabel: '課本例題',
          sectionId: mod.id,
          sectionLabel,
          difficulty: cIdx === 0 ? 'basic' : 'intermediate',
          knowledgePoints: kps,
          questionTypeLabel: '講解例題',
          stemMarkdown: wex.problem_md,
          answerLabel: wex.hint_md ? `提示：${wex.hint_md}` : undefined,
          exerciseNode: {
            type: 'exercise',
            attrs: {
              id: `${mod.id}-wex-${wex.example_id}`,
              points: 5,
              tags: kps,
            },
            content: [
              ...markdownToParagraphNodes(wex.problem_md),
              ...(wex.visual ? visualToNodes(wex.visual, baseUrl) : []),
              {
                type: 'answerSpace',
                attrs: { mode: 'lines', amount: 3 },
              },
              {
                type: 'solution',
                attrs: {
                  teacherOnly: true,
                  shortAnswer: wex.hint_md ?? '',
                },
                content: markdownToParagraphNodes(wex.solution_md),
              },
            ],
          },
          exampleNode: {
            type: 'example',
            attrs: {
              id: `${mod.id}-example-${wex.example_id}`,
              title: wex.title,
            },
            content: exampleContent,
          },
        });
      }
    });
  }

  return out;
}

// ---------------------------------------------------------------------------
// 自動輔助建立（步驟式精靈）：依老師勾選的觀念／難度鋪排
// ---------------------------------------------------------------------------

export interface AssistedHandoutOptions {
  /** 每個模組 id 對應要放入的 concept_id；未列出的模組視為全選 */
  conceptIdsByModule?: Record<string, string[]>;
  /** 是否放入觀念例題（worked examples） */
  includeExamples: boolean;
  /** 是否放入基礎練習題 */
  includeBasicExercises: boolean;
}

/** 依勾選觀念與選項複製出精簡後的模組（不修改原物件） */
export function filterModuleForHandout(
  mod: TextbookModule,
  options: AssistedHandoutOptions,
): TextbookModule {
  const wanted = options.conceptIdsByModule?.[mod.id];
  const concepts = (wanted ? mod.concepts.filter((c) => wanted.includes(c.concept_id)) : mod.concepts).map(
    (c) => (options.includeExamples ? c : { ...c, worked_examples: [] }),
  );
  let exercises: TextbookExercise[] = [];
  if (options.includeBasicExercises) {
    const basics = mod.exercises.filter((e) => e.level === 'basic');
    exercises = basics.length > 0 ? basics : mod.exercises.slice(0, 2);
  }
  return { ...mod, concepts, exercises };
}

export function buildAssistedHandoutContent(
  modules: TextbookModule[],
  options: AssistedHandoutOptions,
  baseUrl = './textbook-modules',
): ChapterDoc['content'] {
  const filtered = modules
    .map((m) => filterModuleForHandout(m, options))
    .filter((m) => m.concepts.length > 0 || m.exercises.length > 0);
  return buildMultiModuleChapterContent(filtered, baseUrl);
}

const EXAM_TYPE_ORDER: Array<TextbookExercise['type']> = [
  'single_choice',
  'multi_choice',
  'fill_in',
  'calculation',
  'short_answer',
];

const EXAM_SECTION_TAGS = ['壹', '貳', '參', '肆', '伍', '陸'];

export interface AssistedExamOptions {
  levels: Array<TextbookExercise['level']>;
}

/** 依難度篩選後，按題型（單選→多選→填充→計算→問答）分大題鋪排考卷 */
export function buildAssistedExamContent(
  modules: TextbookModule[],
  examTitle: string,
  options: AssistedExamOptions,
): ChapterDoc['content'] {
  const firstMod = modules[0];
  const subjectLabel = firstMod?.meta.subject_name || firstMod?.meta.subject || '各科';
  const blocks: Array<Record<string, unknown>> = [
    {
      type: 'examHeader',
      attrs: {
        schoolName: '精選評量試卷',
        examTitle,
        subjectLabel,
        showStudentFields: true,
        showScoreBox: true,
        bindingLine: false,
      },
    },
  ];
  const levels = new Set(options.levels);
  const rangeNote = modules.map((m) => m.meta.section_code || m.meta.section_title).join('、');
  let sectionIndex = 0;
  for (const type of EXAM_TYPE_ORDER) {
    const items: Array<Record<string, unknown>> = [];
    for (const mod of modules) {
      for (const ex of mod.exercises) {
        if (ex.type === type && levels.has(ex.level)) {
          items.push(textbookExerciseToTipTapExercise(mod.id, ex, [mod.meta.section_title]));
        }
      }
    }
    if (items.length === 0) continue;
    blocks.push({
      type: 'subtitleBar',
      attrs: {
        tag: EXAM_SECTION_TAGS[sectionIndex] ?? String(sectionIndex + 1),
        title: EXERCISE_TYPE_LABELS[type] ?? type,
        note: sectionIndex === 0 ? `範圍：${rangeNote}` : `共 ${items.length} 題`,
      },
    });
    blocks.push(...items);
    sectionIndex++;
  }
  return blocks as unknown as ChapterDoc['content'];
}
