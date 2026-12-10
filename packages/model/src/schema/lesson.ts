import { z } from 'zod';
import { BoardObjectSchema, BoardPageSchema } from './board.js';

/**
 * 板書錄音（課堂事件錄製）：記錄白板變更事件與時間，搭配麥克風音訊在 App 內同步重播。
 * 事件資料與音訊以資產（asset）存放，專案 meta 只存清單。
 */

export const PageDiffSchema = z.object({
  id: z.string().min(1),
  add: z.array(BoardObjectSchema).optional(),
  remove: z.array(z.string()).optional(),
  update: z.array(BoardObjectSchema).optional(),
  meta: BoardPageSchema.pick({ layout: true, notes: true, infinite: true, background: true, steps: true })
    .partial()
    .optional(),
});
export type PageDiff = z.infer<typeof PageDiffSchema>;

export const PagesDiffSchema = z.object({
  /** 頁面順序有變（新增、刪除、排序）時的完整頁 id 清單 */
  order: z.array(z.string()).optional(),
  /** 新出現的頁面（完整內容） */
  newPages: z.array(BoardPageSchema).optional(),
  pages: z.array(PageDiffSchema).optional(),
});
export type PagesDiff = z.infer<typeof PagesDiffSchema>;

export const LessonModeSchema = z.enum(['edit', 'present', 'whiteboard']);
export type LessonMode = z.infer<typeof LessonModeSchema>;

const t = z.number().nonnegative();

export const LessonEventSchema = z.discriminatedUnion('k', [
  z.object({ t, k: z.literal('diff'), d: PagesDiffSchema }),
  z.object({ t, k: z.literal('page'), i: z.number().int().min(0) }),
  /** 簡報步驟；null 代表顯示全部 */
  z.object({ t, k: z.literal('step'), s: z.number().int().min(0).nullable() }),
  z.object({ t, k: z.literal('mode'), m: LessonModeSchema }),
  z.object({ t, k: z.literal('reveal'), id: z.string() }),
  /** 重新蓋上所有遮罩 */
  z.object({ t, k: z.literal('masks') }),
  /** 雷射筆位置；x 為 null 代表雷射筆消失 */
  z.object({ t, k: z.literal('laser'), x: z.number().nullable(), y: z.number().nullable() }),
]);
export type LessonEvent = z.infer<typeof LessonEventSchema>;

export const LessonRecordingDataSchema = z.object({
  version: z.literal(1),
  boardId: z.string().min(1),
  durationMs: z.number().nonnegative(),
  initial: z.object({
    pages: z.array(BoardPageSchema),
    pageIdx: z.number().int().min(0),
    step: z.number().int().min(0).nullable(),
    mode: LessonModeSchema,
  }),
  events: z.array(LessonEventSchema),
});
export type LessonRecordingData = z.infer<typeof LessonRecordingDataSchema>;

export const LessonRecordingMetaSchema = z.object({
  id: z.string().min(1),
  boardId: z.string().min(1),
  title: z.string().min(1),
  createdAt: z.string().datetime(),
  durationMs: z.number().nonnegative(),
  /** 事件資料資產檔名（JSON） */
  dataAsset: z.string().min(1),
  /** 音訊資產檔名；拒絕麥克風時為空 */
  audioAsset: z.string().optional(),
  audioMime: z.string().optional(),
  sizeBytes: z.number().nonnegative().default(0),
});
export type LessonRecordingMeta = z.infer<typeof LessonRecordingMetaSchema>;

/** 資產檔名不可含路徑分隔（資料夾儲存模式以單層 assets/ 存放） */
export function lessonAssetNames(id: string, audioMime?: string) {
  const ext = audioMime?.includes('mp4') ? 'm4a' : audioMime?.includes('ogg') ? 'ogg' : 'webm';
  return {
    dataAsset: `lesson-${id}.json`,
    audioAsset: audioMime ? `lesson-${id}.${ext}` : undefined,
  };
}
