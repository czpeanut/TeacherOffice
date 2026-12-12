/**
 * OLE-QS 歷屆段考題庫（存在 Supabase，登入後經伺服器函式取用；見 scripts/oleqs/README.md）。
 * 題目轉成 TextbookModule，沿用考卷精靈既有的題型／難度／題數挑題流程。
 */
import type { ExerciseType, TextbookExercise, TextbookModule } from './modularTextbook.js';

export type OleqsLevelKey = 'J' | 'S';
type LevelName = TextbookExercise['level'];

export interface OleqsBankUnitMeta {
  id: string;
  lv: OleqsLevelKey;
  g: number;
  /** 國中：1 上、2 下；高中為 0 */
  s: number;
  /** 對應課頁課綱科目鍵（math、history…） */
  subj: string;
  /** 出版社（翰林／康軒／南一）；高中標準課綱與英語文法主題為空字串 */
  pub: string;
  /** 高中冊別（數學1（必修）…） */
  book: string;
  ch: string;
  code: string;
  title: string;
  /** 各題型在 [基礎, 進階, 挑戰] 的題數 */
  n: Partial<Record<ExerciseType, [number, number, number]>>;
  total: number;
}

export interface OleqsBankQuestion {
  /** OLE-QS 題目 id */
  id: string;
  /** 章節 id */
  u: string;
  t: ExerciseType;
  l: LevelName;
  /** 出處（例：111 台中五權 八上第1次段考） */
  src: string;
  q: string;
  o?: string[];
  a: string;
  e?: string;
  /** 題幹附圖：[圖檔鍵, 寬 px, 高 px] */
  im?: Array<[string, number, number]>;
}

/** 伺服器回傳：所涉章節與抽中（或該頁）的題目 */
export interface OleqsBankResult {
  units: OleqsBankUnitMeta[];
  questions: OleqsBankQuestion[];
  /** 今日剩餘可取題數 */
  remaining?: number;
}

export interface OleqsPickRequest {
  unitIds: string[];
  levels: LevelName[];
  typeCounts: Partial<Record<ExerciseType, number>>;
  /** 排除的「章節id::題型」 */
  excluded?: string[];
}

export interface OleqsBrowseRequest {
  unitIds: string[];
  level?: LevelName | null;
  query?: string | null;
  offset: number;
  limit?: number;
}

/**
 * 段考題庫來源（雲端）：只能取章節目錄、伺服器抽題、分頁瀏覽與取過題目的附圖。
 * 實作在 apps/web（經 @lectern/cloud 呼叫 Supabase 函式）。
 */
export interface OleqsBankSource {
  index(grade: number): Promise<OleqsBankUnitMeta[]>;
  pick(req: OleqsPickRequest): Promise<OleqsBankResult>;
  browse(req: OleqsBrowseRequest): Promise<OleqsBankResult & { total: number }>;
  /** 讀取附圖（只限取過的題目） */
  image(key: string): Promise<Blob>;
}

export type OleqsBankErrorCode = 'login' | 'limit' | 'network';

export class OleqsBankError extends Error {
  constructor(
    readonly code: OleqsBankErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'OleqsBankError';
  }
}

/** 題目中的附圖先以此前綴標記，組卷或插入時再換成 data URL */
export const OLEQS_IMAGE_SCHEME = 'oleqs-img:';

/** 依原圖像素寬估算版面寬度百分比（掃描約 150 dpi，A4 內文寬約 1000 px） */
export function oleqsFigureWidth(px: number): number {
  return Math.max(20, Math.min(85, Math.round(px / 10)));
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}

/**
 * 把內容中段考附圖（oleqs-img:<鍵>）換成 data URL，讓專案離線、匯出 .lectern 後仍可顯示。
 * 讀取失敗的圖保留標記（之後可再補）。
 */
export async function inlineOleqsFigures<T>(content: T, loadImage: (key: string) => Promise<Blob>): Promise<T> {
  const nodes: Array<Record<string, unknown>> = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      const obj = n as Record<string, unknown>;
      const attrs = obj.attrs as Record<string, unknown> | undefined;
      if (
        obj.type === 'figure' &&
        typeof attrs?.imageDataUrl === 'string' &&
        attrs.imageDataUrl.startsWith(OLEQS_IMAGE_SCHEME)
      ) {
        nodes.push(attrs);
      }
      walk(obj.content);
    }
  };
  walk(content);
  const cache = new Map<string, Promise<string>>();
  await Promise.all(
    nodes.map(async (attrs) => {
      const key = (attrs.imageDataUrl as string).slice(OLEQS_IMAGE_SCHEME.length);
      let p = cache.get(key);
      if (!p) {
        p = loadImage(key).then(blobToDataUrl);
        cache.set(key, p);
      }
      try {
        attrs.imageDataUrl = await p;
      } catch {
        /* 保留標記 */
      }
    }),
  );
  return content;
}

const LEVEL_INDEX: Record<LevelName, number> = { basic: 0, intermediate: 1, advanced: 2 };

export function oleqsIndexKey(grade: number): string {
  return `${grade >= 10 ? 'S' : 'J'}${grade}`;
}

/** 章節在指定難度下各題型可用題數 */
export function countOleqsUnitByType(unit: OleqsBankUnitMeta, levels: LevelName[]): Record<ExerciseType, number> {
  const out = {
    single_choice: 0,
    multi_choice: 0,
    fill_in: 0,
    calculation: 0,
    short_answer: 0,
  } as Record<ExerciseType, number>;
  for (const [t, arr] of Object.entries(unit.n) as Array<[ExerciseType, [number, number, number]]>) {
    out[t] = levels.reduce((n, lv) => n + (arr[LEVEL_INDEX[lv]] ?? 0), 0);
  }
  return out;
}

/** 依出版社分組顯示用的章節標籤，例如「翰林 1-1 乘法公式」 */
function titleBigrams(raw: string): Set<string> {
  const han = Array.from(raw).filter((c) => /[\u4e00-\u9fff]/.test(c));
  const out = new Set<string>();
  for (let i = 0; i < han.length - 1; i++) out.add(han[i] + han[i + 1]);
  return out;
}

/**
 * 依課本模組章節（標題、學期）推薦對應的段考題庫章節。
 * 各版本章節編號與課綱模組不一致，改以標題雙字重疊度比對；國中限同學期。
 */
export function suggestOleqsUnitsForSections(
  sections: Array<{ title: string; semester?: string }>,
  units: OleqsBankUnitMeta[],
): string[] {
  const picked = new Set<string>();
  for (const sec of sections) {
    const a = titleBigrams(sec.title);
    if (a.size === 0) continue;
    const sem = sec.semester === '上' ? 1 : sec.semester === '下' ? 2 : 0;
    const scored = units
      .filter((u) => u.lv !== 'J' || sem === 0 || u.s === sem)
      .map((u) => {
        const b = titleBigrams(u.title);
        let inter = 0;
        for (const x of a) if (b.has(x)) inter++;
        return { id: u.id, score: inter / Math.max(1, a.size + b.size - inter) };
      })
      .filter((x) => x.score > 0)
      .sort((x, y) => y.score - x.score);
    const best = scored[0]?.score ?? 0;
    if (best < 0.1) continue;
    for (const x of scored.slice(0, 3)) if (x.score >= best * 0.6) picked.add(x.id);
  }
  return [...picked];
}

export function oleqsUnitLabel(unit: Pick<OleqsBankUnitMeta, 'pub' | 'code' | 'title'>): string {
  return `${unit.code} ${unit.title}`.trim();
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const SUBJECT_NAMES: Record<string, string> = {
  math: '數學',
  english: '英語',
  chinese: '國文',
  history: '歷史',
  geography: '地理',
  civics: '公民',
  biology: '生物',
  science: '自然',
  earth_science: '地球科學',
  physics: '物理',
  chemistry: '化學',
};

/** 伺服器題目 → 課本練習題格式 */
export function oleqsQuestionToExercise(q: OleqsBankQuestion): TextbookExercise {
  return {
    exercise_id: q.id,
    type: q.t,
    level: q.l,
    question_md: q.q,
    options: q.o,
    answer: q.a,
    explanation_md: q.e ? q.e : `參考答案：${q.a}${q.src ? `（${q.src}）` : ''}`,
    source_label: q.src,
    ...(q.im?.length
      ? { figures: q.im.map(([key, w]) => ({ src: `${OLEQS_IMAGE_SCHEME}${key}`, width: oleqsFigureWidth(w) })) }
      : {}),
  };
}

/** 章節 → TextbookModule（只有 exercises），id 為 oleqs-<章節id> */
export function oleqsUnitToModule(
  unit: OleqsBankUnitMeta,
  questions: OleqsBankQuestion[],
  random: () => number = Math.random,
): TextbookModule {
  const exercises = questions.filter((q) => q.u === unit.id).map(oleqsQuestionToExercise);
  const byLevel = (['basic', 'intermediate', 'advanced'] as LevelName[]).flatMap((lv) =>
    shuffled(
      exercises.filter((e) => e.level === lv),
      random,
    ),
  );
  const semester = unit.lv === 'J' ? (unit.s === 1 ? '上' : unit.s === 2 ? '下' : '') : '';
  return {
    id: `oleqs-${unit.id}`,
    version: '1',
    meta: {
      stage: unit.lv === 'J' ? 'junior_high' : 'senior_high',
      grade: unit.g,
      semester,
      subject: unit.subj,
      subject_name: SUBJECT_NAMES[unit.subj] ?? unit.subj,
      unit_title: unit.ch || unit.book,
      section_code: unit.code,
      section_title: unit.title,
      module_type: 'core',
      tags: ['歷屆段考', unit.pub].filter(Boolean),
    },
    concepts: [],
    exercises: byLevel,
  };
}

/** 伺服器結果 → 依章節分組的 TextbookModule（沒有題目的章節略過） */
export function oleqsResultToModules(result: OleqsBankResult, random: () => number = Math.random): TextbookModule[] {
  return result.units
    .map((u) => oleqsUnitToModule(u, result.questions, random))
    .filter((m) => m.exercises.length > 0);
}
