import type { ChapterDoc } from '@lectern/model';
import { parseStemWithInlineMath } from './oleqsClient.js';
import { mermaidToSvg } from '@lectern/math';

export interface TextbookSectionRef {
  id: string;
  section_code: string;
  section_title: string;
  module_path: string;
  status?: string;
  /** 該節的課外補充模組 */
  extensions?: TextbookSectionExtension[];
}

export interface TextbookSectionExtension {
  id: string;
  title: string;
  module_path: string;
  status?: string;
}

export interface TextbookUnit {
  unit_code: string;
  unit_title: string;
  /** 上／下／全 */
  semester: string;
  /** 部定必修／加深加廣選修／延伸補充（v3.1 起） */
  course_type?: string;
  sections: TextbookSectionRef[];
}

/** 課外補充標題去掉「【課外補充】」前綴 */
export function extensionShortTitle(title: string): string {
  return title.replace(/^【課外補充】\s*/, '').trim();
}

/** 單元標籤：必修只顯示學期，選修加註類型 */
export function unitSemesterLabel(unit: Pick<TextbookUnit, 'semester' | 'course_type'>): string {
  return unit.course_type && unit.course_type !== '部定必修' ? `${unit.semester}・${unit.course_type}` : unit.semester;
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
  /** 人工校訂的簡答；缺少時以 deriveShortAnswer 由詳解推導。 */
  answer_md?: string;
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
  /** 歷屆段考題出處（例：111 台中五權 八上第1次段考） */
  source_label?: string;
  /** 題幹附圖（src 可為網址或 data URL；width 為版面寬度百分比） */
  figures?: Array<{ src: string; width: number }>;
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

const INLINE_TAG = /(\*\*|<\/?(?:u|ins|b|strong|i|em)>|<br\s*\/?>|<\/?[a-zA-Z][a-zA-Z0-9]*(?:\s[^<>]*)?>)/;

/** 行內 Markdown／HTML：**粗體**、<u>畫線</u>、<i>斜體</i>、<br>；數學式以 $…$ 包住，其餘標籤去除 */
function parseRichInline(text: string): Array<Record<string, unknown>> {
  const nodes: Array<Record<string, unknown>> = [];
  const active = { bold: false, italic: false, underline: false };
  const boldPairs = (text.replace(/\$\$[^$\n]+\$\$|\$[^$\n]+\$/g, '').match(/\*\*/g) ?? []).length % 2 === 0;
  const markList = () =>
    (Object.keys(active) as Array<keyof typeof active>).filter((k) => active[k]).map((type) => ({ type }));
  for (const part of text.split(/(\$\$[^$\n]+\$\$|\$[^$\n]+\$)/g)) {
    if (!part) continue;
    if (/^\$[\s\S]*\$$/.test(part) && part.length > 2) {
      nodes.push(...parseStemWithInlineMath(part));
      continue;
    }
    for (const tok of part.split(INLINE_TAG)) {
      if (!tok) continue;
      if (tok === '**' && boldPairs) {
        active.bold = !active.bold;
        continue;
      }
      const tag = tok.match(/^<(\/?)([a-zA-Z][a-zA-Z0-9]*)/);
      if (tag && tok.endsWith('>')) {
        const name = tag[2].toLowerCase();
        const on = tag[1] !== '/';
        if (name === 'u' || name === 'ins') active.underline = on;
        else if (name === 'b' || name === 'strong') active.bold = on;
        else if (name === 'i' || name === 'em') active.italic = on;
        else if (name === 'br') nodes.push({ type: 'hardBreak' });
        continue;
      }
      const marks = markList();
      nodes.push(marks.length ? { type: 'text', text: tok, marks } : { type: 'text', text: tok });
    }
  }
  return nodes.length > 0 ? nodes : [{ type: 'text', text: '' }];
}

const TABLE_SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;

function splitTableRow(line: string): string[] {
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
  return cells.map((c) => c.trim());
}

function markdownToParagraphNodes(md: string): Array<Record<string, unknown>> {
  const lines = md
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  const nodes: Array<Record<string, unknown>> = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    // Markdown 表格：連續以 | 開頭的列
    if (trimmed.startsWith('|') && trimmed.indexOf('|', 1) > 0) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const row = lines[i].trim();
        if (!TABLE_SEPARATOR.test(row)) rows.push(splitTableRow(row));
        i++;
      }
      i--;
      if (rows.length > 0) {
        const width = Math.max(...rows.map((r) => r.length));
        const pad = (r: string[]) => [...r, ...Array(width - r.length).fill('')];
        nodes.push(makeTable(pad(rows[0]), rows.slice(1).map(pad)));
        continue;
      }
    }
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
          mermaidCode: vis.code,
          widthPercent: 100,
        },
      },
    ];
  }
  return [];
}

function finalValueOf(part: string): string {
  const maths = [...part.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g)].map((m) => (m[1] ?? m[2] ?? '').trim());
  if (maths.length === 0) return '';
  let last = maths[maths.length - 1]
    .replace(/\\(?:begin|end)\{[a-z*]+\}/g, '')
    .replace(/\\\\/g, ' ')
    .replace(/&/g, '')
    .trim();
  const cut = Math.max(last.lastIndexOf('='), last.lastIndexOf('\\implies'), last.lastIndexOf('\\Rightarrow'));
  if (cut >= 0) {
    last = last.slice(cut).replace(/^(?:=|\\implies|\\Rightarrow)/, '').trim();
  }
  last = last.replace(/[。，,.\s]+$/, '');
  if (!last || last.length > 40) return '';
  // 只剩運算／關係符號（如「>」）時不是答案
  if (/^(?:[<>=]|\\(?:le|ge|lt|gt|neq|leq|geq))+$/.test(last)) return '';
  return `$${last}$`;
}

/** 文字型詳解：取最後一句短結論（去掉「故」「所以」等開頭） */
function lastConclusion(md: string): string {
  const plain = md.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/[*#>]/g, '').trim();
  const sentences = plain
    .split(/[。！\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  const marked = plain.match(/答案(?:為|是|[:：])\s*([^。；\n]{1,30})/);
  if (marked) return marked[1].trim();
  const last = sentences[sentences.length - 1] ?? '';
  if (!/^(?:故|所以|因此)/.test(last)) return '';
  const cleaned = last.replace(/^(?:故|所以|因此)[，,]?\s*/, '').replace(/[，,；;]$/, '');
  return cleaned.length >= 2 && cleaned.length <= 36 ? cleaned : '';
}

/**
 * 從例題詳解推出簡答：取每個小題最後一個算式的結果（最後一個「=」右側）。
 * 推不出來時回傳空字串，由老師自行填寫。
 */
export function deriveShortAnswer(solutionMd: string, problemMd = ''): string {
  if (!solutionMd) return '';
  // 題目以「1. 2.」分小題時，詳解也依同樣的編號拆開（避免把詳解步驟編號誤當小題）
  const dotted = (problemMd.match(/(?:^|\n)\s*\d+\.\s/g) ?? []).length >= 2;
  const marker = dotted ? /^(?:\(\d+\)|（\d+）|\d+\.)/ : /^(?:\(\d+\)|（\d+）)/;
  const parts = solutionMd
    .split(dotted ? /(?:^|\n)\s*(?=\(\d+\)|（\d+）|\d+\.\s)/ : /(?:^|\n)\s*(?=\(\d+\)|（\d+）)/)
    .filter((p) => p.trim());
  const labeled = parts.filter((p) => marker.test(p.trim()));
  if (labeled.length >= 2) {
    const answers = labeled.map((p) => {
      const raw = (p.trim().match(marker) ?? [''])[0];
      const label = /^\d+\.$/.test(raw) ? `(${raw.slice(0, -1)})` : raw;
      const v = finalValueOf(p);
      return v ? `${label} ${v}` : '';
    });
    return answers.every(Boolean) ? answers.join('；') : '';
  }
  return finalValueOf(solutionMd) || lastConclusion(solutionMd);
}

/** 估計選項在版面上的寬度（以中文字寬 em 計） */
export function estimateOptionWidthEm(text: string): number {
  const plain = text
    .replace(/\\(?:d?frac|sqrt|text|mathrm|left|right)/g, ' ')
    .replace(/\\[a-zA-Z]+/g, 'x')
    .replace(/[{}$^_\\]/g, '');
  let w = 0;
  for (const ch of plain) w += /[⺀-￿]/.test(ch) ? 1 : 0.55;
  return w;
}

/** 台灣考卷慣例：短選項一列兩個，否則一個選項一列 */
export function chooseOptionColumns(options: string[], narrow = true): 1 | 2 {
  const limit = narrow ? 8 : 17;
  return options.every((o) => estimateOptionWidthEm(o.replace(/^\([A-Za-z0-9]+\)\s*/, '')) <= limit) ? 2 : 1;
}

export interface ExerciseNodeOptions {
  /** 教師版是否顯示完整詳解；預設只顯示簡答 */
  showDetail?: boolean;
  /** 欄寬較窄（雙欄考卷）時選項較容易換成一列一個 */
  narrow?: boolean;
  points?: number;
}

/** 題目來源參照：段考題庫為 oleqs:<題號>，課本模組為 tb:<模組>:<題號> */
export function exerciseSourceRef(modId: string, exerciseId: string): string {
  return modId.startsWith('oleqs-') ? `oleqs:${exerciseId}` : `tb:${modId}:${exerciseId}`;
}

function textbookExerciseToTipTapExercise(
  modId: string,
  ex: TextbookExercise,
  extraTags?: string[],
  opts: ExerciseNodeOptions = {},
): Record<string, unknown> {
  const exContent: Array<Record<string, unknown>> = [
    ...markdownToParagraphNodes(ex.question_md),
    ...exerciseFigureNodes(ex),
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
        columns: chooseOptionColumns(ex.options, opts.narrow ?? true),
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
      showDetail: opts.showDetail ?? false,
    },
    content: markdownToParagraphNodes(ex.explanation_md || `參考答案：${ex.answer}`),
  });

  return {
    type: 'exercise',
    attrs: {
      id: `${modId}-${ex.exercise_id}`,
      sourceRef: exerciseSourceRef(modId, ex.exercise_id),
      qtype: ex.type,
      points: opts.points ?? 5,
      difficulty: ex.level === 'basic' ? 'easy' : ex.level === 'advanced' ? 'hard' : 'medium',
      tags: [
        ...(extraTags ?? []),
        ...(ex.source_label ? ['歷屆段考', ex.source_label] : []),
      ],
    },
    content: exContent,
  };
}

function exerciseFigureNodes(ex: TextbookExercise): Array<Record<string, unknown>> {
  return (ex.figures ?? []).map((fig) => ({
    type: 'figure',
    attrs: { kind: 'image', caption: '', imageDataUrl: fig.src, imageWidth: fig.width },
  }));
}

function textbookExerciseToTipTapExample(
  modId: string,
  ex: TextbookExercise,
  title: string,
): Record<string, unknown> {
  const content: Array<Record<string, unknown>> = [
    ...markdownToParagraphNodes(ex.question_md),
    ...exerciseFigureNodes(ex),
  ];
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
        columns: chooseOptionColumns(ex.options, false),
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
      showDetail: false,
    },
    content: markdownToParagraphNodes(ex.explanation_md || `參考答案：${ex.answer}`),
  });

  return {
    type: 'example',
    attrs: {
      id: `${modId}-ex-${ex.exercise_id}`,
      title,
      sourceRef: exerciseSourceRef(modId, ex.exercise_id),
      qtype: ex.type,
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
          shortAnswer: ex.answer_md?.trim() || deriveShortAnswer(ex.solution_md, ex.problem_md),
          showDetail: false,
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
  /** 題幹附圖網址（預覽用） */
  figures?: string[];
  options?: string[];
  answerLabel?: string;
  /** 題目來源參照（班級練習紀錄比對用） */
  sourceRef?: string;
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
        ...(ex.figures?.length ? { figures: ex.figures.map((f) => f.src) } : {}),
        options: ex.options,
        answerLabel: ex.answer,
        sourceRef: exerciseSourceRef(mod.id, ex.exercise_id),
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
            shortAnswer: wex.answer_md?.trim() || deriveShortAnswer(wex.solution_md, wex.problem_md),
            showDetail: false,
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
          sourceRef: `tb:${mod.id}:wex:${wex.example_id}`,
          exerciseNode: {
            type: 'exercise',
            attrs: {
              id: `${mod.id}-wex-${wex.example_id}`,
              sourceRef: `tb:${mod.id}:wex:${wex.example_id}`,
              qtype: 'worked_example',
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
              sourceRef: `tb:${mod.id}:wex:${wex.example_id}`,
              qtype: 'worked_example',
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
// 自動輔助建立（步驟式精靈）：依老師勾選的觀念／題型／難度鋪排
// ---------------------------------------------------------------------------

export interface AssistedHandoutOptions {
  /** 每個模組 id 對應要放入的 concept_id；未列出的模組視為全選 */
  conceptIdsByModule?: Record<string, string[]>;
  /** 是否放入觀念例題（worked examples） */
  includeExamples: boolean;
  /** 是否放入基礎練習題 */
  includeBasicExercises: boolean;
  /** 例題與練習題的教師版是否附完整詳解（預設只給簡答） */
  includeExerciseDetail?: boolean;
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
  const blocks = buildMultiModuleChapterContent(filtered, baseUrl) as unknown as Array<Record<string, unknown>>;
  if (options.includeExerciseDetail) {
    for (const b of blocks) {
      if (b.type !== 'exercise' && b.type !== 'example') continue;
      for (const c of (b.content as Array<Record<string, unknown>>) ?? []) {
        if (c.type === 'solution') c.attrs = { ...(c.attrs as object), showDetail: true };
      }
    }
  }
  return blocks as unknown as ChapterDoc['content'];
}

export type ExerciseType = TextbookExercise['type'];
export type ExerciseLevel = TextbookExercise['level'];

export const EXAM_TYPE_ORDER: ExerciseType[] = [
  'single_choice',
  'multi_choice',
  'fill_in',
  'calculation',
  'short_answer',
];

export const EXAM_TYPE_TITLES: Record<ExerciseType, string> = {
  single_choice: '單一選擇題',
  multi_choice: '多重選擇題',
  fill_in: '填充題',
  calculation: '計算題',
  short_answer: '問答題',
};

export const EXAM_TYPE_DEFAULT_POINTS: Record<ExerciseType, number> = {
  single_choice: 4,
  multi_choice: 5,
  fill_in: 4,
  calculation: 8,
  short_answer: 8,
};

const EXAM_SECTION_TAGS = ['一', '二', '三', '四', '五', '六'];
const LEVEL_ORDER: ExerciseLevel[] = ['basic', 'intermediate', 'advanced'];

export interface AssistedExamOptions {
  levels: ExerciseLevel[];
  /** 每種難度指定題數配比（選填；有設定時優先依配比抽題） */
  levelCounts?: Partial<Record<ExerciseLevel, number>>;
  /** 每種題型最多放幾題；未指定則全放，0 代表不放 */
  typeCounts?: Partial<Record<ExerciseType, number>>;
  /** 個別章節（模組 id）排除的題型 */
  excludedTypesByModule?: Record<string, ExerciseType[]>;
  /** 教師版附完整詳解（預設只給簡答） */
  includeDetail?: boolean;
  /** 雙欄版面（選項欄寬較窄） */
  twoColumn?: boolean;
  pointsByType?: Partial<Record<ExerciseType, number>>;
}

export interface PickedExamGroup {
  type: ExerciseType;
  items: Array<{ mod: TextbookModule; ex: TextbookExercise }>;
}

/** 某章節在指定難度下各題型的可用題數 */
export function countExercisesByType(
  mod: TextbookModule,
  levels: ExerciseLevel[],
): Record<ExerciseType, number> {
  const out = Object.fromEntries(EXAM_TYPE_ORDER.map((t) => [t, 0])) as Record<ExerciseType, number>;
  for (const ex of mod.exercises) {
    if (levels.includes(ex.level)) out[ex.type] = (out[ex.type] ?? 0) + 1;
  }
  return out;
}

/** 依範圍、題型、難度挑出題目（各章節輪流取，同章節由易到難；若有 levelCounts 則依難度配比取題） */
export function pickExamExercises(modules: TextbookModule[], options: AssistedExamOptions): PickedExamGroup[] {
  const levels = new Set(options.levels);
  const modIndex = new Map(modules.map((m, i) => [m.id, i]));
  const hasLevelCounts =
    options.levelCounts &&
    LEVEL_ORDER.some((lv) => (options.levelCounts?.[lv] ?? 0) > 0);
  const levelRemaining: Record<ExerciseLevel, number> = {
    basic: options.levelCounts?.basic ?? 0,
    intermediate: options.levelCounts?.intermediate ?? 0,
    advanced: options.levelCounts?.advanced ?? 0,
  };

  const out: PickedExamGroup[] = [];
  for (const type of EXAM_TYPE_ORDER) {
    const perModule = modules.map((mod) => {
      if (options.excludedTypesByModule?.[mod.id]?.includes(type)) return [];
      return mod.exercises
        .filter((ex) => ex.type === type && levels.has(ex.level))
        .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level))
        .map((ex) => ({ mod, ex }));
    });
    const available = perModule.reduce((n, l) => n + l.length, 0);
    const limit = Math.min(available, options.typeCounts?.[type] ?? available);
    if (limit <= 0) continue;
    const picked: PickedExamGroup['items'] = [];
    const pickedIds = new Set<string>();

    if (hasLevelCounts) {
      // First pass: pick up to each level's remaining quota
      for (const lv of LEVEL_ORDER) {
        if (picked.length >= limit) break;
        const lvPerMod = perModule.map((list) => list.filter((item) => item.ex.level === lv));
        for (let round = 0; picked.length < limit && levelRemaining[lv] > 0; round++) {
          let addedInRound = false;
          for (const list of lvPerMod) {
            if (round < list.length && picked.length < limit && levelRemaining[lv] > 0) {
              const item = list[round];
              const key = `${item.mod.id}::${item.ex.exercise_id}`;
              if (!pickedIds.has(key)) {
                pickedIds.add(key);
                picked.push(item);
                levelRemaining[lv] -= 1;
                addedInRound = true;
              }
            }
          }
          if (!addedInRound) break;
        }
      }
    }

    // Fill remaining up to limit (when no levelCounts or a level didn't have enough questions)
    for (let round = 0; picked.length < limit; round++) {
      let addedInRound = false;
      for (const list of perModule) {
        if (round < list.length && picked.length < limit) {
          const item = list[round];
          const key = `${item.mod.id}::${item.ex.exercise_id}`;
          if (!pickedIds.has(key)) {
            pickedIds.add(key);
            picked.push(item);
            addedInRound = true;
          }
        }
      }
      if (!addedInRound) break;
    }

    picked.sort((a, b) => {
      const modDiff = (modIndex.get(a.mod.id) ?? 0) - (modIndex.get(b.mod.id) ?? 0);
      if (modDiff !== 0) return modDiff;
      return LEVEL_ORDER.indexOf(a.ex.level) - LEVEL_ORDER.indexOf(b.ex.level);
    });
    out.push({ type, items: picked });
  }
  return out;
}

/** 依題型（單選→多選→填充→計算→問答）分大題鋪排考卷 */
export function buildAssistedExamContent(
  modules: TextbookModule[],
  examTitle: string,
  options: AssistedExamOptions,
): ChapterDoc['content'] {
  const firstMod = modules[0];
  const subjectLabel = firstMod?.meta.subject_name || firstMod?.meta.subject || '';
  const blocks: Array<Record<string, unknown>> = [
    {
      type: 'examHeader',
      attrs: {
        schoolName: '',
        examTitle,
        subjectLabel,
        showStudentFields: true,
        showScoreBox: true,
        bindingLine: false,
      },
    },
  ];
  pickExamExercises(modules, options).forEach((g, i) => {
    const points = options.pointsByType?.[g.type] ?? EXAM_TYPE_DEFAULT_POINTS[g.type];
    blocks.push({
      type: 'subtitleBar',
      attrs: {
        tag: EXAM_SECTION_TAGS[i] ?? String(i + 1),
        title: EXAM_TYPE_TITLES[g.type],
        note: `每題 ${points} 分，共 ${points * g.items.length} 分`,
      },
    });
    for (const { mod, ex } of g.items) {
      blocks.push(
        textbookExerciseToTipTapExercise(mod.id, ex, [mod.meta.section_title], {
          showDetail: options.includeDetail ?? false,
          narrow: options.twoColumn ?? true,
          points,
        }),
      );
    }
  });
  return blocks as unknown as ChapterDoc['content'];
}
