/**
 * OLE-QS 歷屆段考題庫（依章節切分的靜態快照，由 scripts/oleqs/build-bank.mjs 產生）。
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
  /** 題目在原卷中的鍵（id = 原卷 id + '_' + k） */
  k: string;
  /** papers 索引 */
  p: number;
  t: ExerciseType;
  l: LevelName;
  q: string;
  o?: string[];
  a: string;
  e?: string;
  /** 1 = 原卷附答案卷 */
  v?: 1;
  /** 題幹附圖：[圖檔鍵, 寬 px, 高 px] */
  im?: Array<[string, number, number]>;
}

const PAGES_IMAGE_BASE = 'https://czpeanut.github.io/TeacherOffice/oleqs-img';

/** 附圖網址根：網站同源讀取；桌面版（未打包附圖）改讀 GitHub Pages */
export function oleqsImageBase(): string {
  if (typeof location === 'undefined') return PAGES_IMAGE_BASE;
  const web = /^https?:$/.test(location.protocol) && !location.hostname.endsWith('tauri.localhost');
  return web ? new URL('./oleqs-img', location.href).href.replace(/\/$/, '') : PAGES_IMAGE_BASE;
}

/** 依原圖像素寬估算版面寬度百分比（掃描約 150 dpi，A4 內文寬約 1000 px） */
export function oleqsFigureWidth(px: number): number {
  return Math.max(20, Math.min(85, Math.round(px / 10)));
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * 把內容中段考附圖的網址換成 data URL，讓專案離線、匯出 .lectern 後仍可顯示。
 * 讀取失敗的圖保留原網址。
 */
export async function inlineOleqsFigures<T>(content: T, base = oleqsImageBase()): Promise<T> {
  const nodes: Array<Record<string, unknown>> = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      const obj = n as Record<string, unknown>;
      const attrs = obj.attrs as Record<string, unknown> | undefined;
      if (obj.type === 'figure' && typeof attrs?.imageDataUrl === 'string' && attrs.imageDataUrl.startsWith(base)) {
        nodes.push(attrs);
      }
      walk(obj.content);
    }
  };
  walk(content);
  const cache = new Map<string, Promise<string>>();
  await Promise.all(
    nodes.map(async (attrs) => {
      const url = attrs.imageDataUrl as string;
      let p = cache.get(url);
      if (!p) {
        p = fetch(url).then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.blob().then(blobToDataUrl);
        });
        cache.set(url, p);
      }
      try {
        attrs.imageDataUrl = await p;
      } catch {
        /* 保留網址 */
      }
    }),
  );
  return content;
}

export interface OleqsBankUnit extends Omit<OleqsBankUnitMeta, 'n' | 'total'> {
  papers: Array<[paperId: string, label: string]>;
  questions: OleqsBankQuestion[];
}

const LEVEL_INDEX: Record<LevelName, number> = { basic: 0, intermediate: 1, advanced: 2 };
const DEFAULT_BASE = './oleqs';

const indexCache = new Map<string, Promise<OleqsBankUnitMeta[]>>();
const unitCache = new Map<string, Promise<OleqsBankUnit>>();

export function oleqsIndexKey(grade: number): string {
  return `${grade >= 10 ? 'S' : 'J'}${grade}`;
}

/** 某年級的段考題庫章節清單（含各題型、難度題數）；無資料時回傳空陣列 */
export function fetchOleqsBankIndex(grade: number, baseUrl = DEFAULT_BASE): Promise<OleqsBankUnitMeta[]> {
  const key = `${baseUrl}|${oleqsIndexKey(grade)}`;
  let p = indexCache.get(key);
  if (!p) {
    p = fetch(`${baseUrl}/index/${oleqsIndexKey(grade)}.json`)
      .then(async (res) => {
        if (res.status === 404) return [];
        if (!res.ok) throw new Error(`無法載入段考題庫索引：HTTP ${res.status}`);
        return ((await res.json()) as { units: OleqsBankUnitMeta[] }).units;
      })
      .catch((err: unknown) => {
        indexCache.delete(key);
        throw err;
      });
    indexCache.set(key, p);
  }
  return p;
}

export function fetchOleqsBankUnit(id: string, baseUrl = DEFAULT_BASE): Promise<OleqsBankUnit> {
  const key = `${baseUrl}|${id}`;
  let p = unitCache.get(key);
  if (!p) {
    p = fetch(`${baseUrl}/units/${encodeURIComponent(id)}.json`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`無法載入段考題庫章節：HTTP ${res.status}`);
        return (await res.json()) as OleqsBankUnit;
      })
      .catch((err: unknown) => {
        unitCache.delete(key);
        throw err;
      });
    unitCache.set(key, p);
  }
  return p;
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

/**
 * 段考題庫章節 → TextbookModule（只有 exercises）。
 * 同難度內隨機排序，讓每次組卷抽到不同題目；random 可注入以利測試。
 */
export function oleqsUnitToModule(
  unit: OleqsBankUnit,
  random: () => number = Math.random,
  imageBase: string = oleqsImageBase(),
): TextbookModule {
  const exercises: TextbookExercise[] = unit.questions.map((q) => {
    const [paperId, label] = unit.papers[q.p] ?? ['', ''];
    return {
      exercise_id: paperId ? `${paperId}_${q.k}` : q.k,
      type: q.t,
      level: q.l,
      question_md: q.q,
      options: q.o,
      answer: q.a,
      explanation_md: q.e ? q.e : `參考答案：${q.a}（${label}）`,
      source_label: label,
      ...(q.im?.length
        ? { figures: q.im.map(([key, w]) => ({ src: `${imageBase}/${key}.webp`, width: oleqsFigureWidth(w) })) }
        : {}),
    };
  });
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
