import { z } from 'zod';
import { LessonRecordingMetaSchema } from './lesson.js';

export const CURRENT_SCHEMA_VERSION = 6;

export const SubjectSchema = z.enum([
  'general',
  'chinese',
  'english',
  'math',
  'science',
  'social',
]);
export type Subject = z.infer<typeof SubjectSchema>;

export const SubjectPackSchema = z.enum([
  'math',
  'science',
  'chinese',
  'english',
  'social',
]);
export type SubjectPack = z.infer<typeof SubjectPackSchema>;

export const LayoutPresetSchema = z.enum([
  'handout',
  'exam-a4',
  'exam-b4',
  'booklet',
  'worksheet',
  /** A4 單欄考卷（v4 起） */
  'exam-single',
]);
export type LayoutPreset = z.infer<typeof LayoutPresetSchema>;

/** 考卷版面：題目以考卷樣式（題號、作答括號、大題）呈現 */
export function isExamLayout(layout: LayoutPreset | string | undefined): boolean {
  return layout === 'exam-a4' || layout === 'exam-b4' || layout === 'exam-single';
}

/** 雙欄排版的版面 */
export function isTwoColumnLayout(layout: LayoutPreset | string | undefined): boolean {
  return layout === 'exam-a4' || layout === 'exam-b4';
}

export const PaperSizeSchema = z.enum(['A4', 'B4', 'A5']);
export type PaperSize = z.infer<typeof PaperSizeSchema>;

export const PageOrientationSchema = z.enum(['portrait', 'landscape']);
export type PageOrientation = z.infer<typeof PageOrientationSchema>;

export const MarginPresetSchema = z.enum(['normal', 'narrow', 'moderate', 'wide']);
export type MarginPreset = z.infer<typeof MarginPresetSchema>;

/** Page setup shared by the editor's page view and print/preview (schema v2). */
export const PageSetupSchema = z.object({
  paperSize: PaperSizeSchema.default('A4'),
  orientation: PageOrientationSchema.default('portrait'),
  margin: MarginPresetSchema.default('normal'),
  headerText: z.string().default(''),
});
export type PageSetup = z.infer<typeof PageSetupSchema>;

/** Paper implied by a layout preset: B4 exams are landscape, booklets are A5. */
export function defaultPageSetupForLayout(layout: LayoutPreset | string | undefined): PageSetup {
  if (layout === 'exam-b4') return { paperSize: 'B4', orientation: 'landscape', margin: 'normal', headerText: '' };
  if (layout === 'booklet') return { paperSize: 'A5', orientation: 'portrait', margin: 'narrow', headerText: '' };
  return { paperSize: 'A4', orientation: 'portrait', margin: 'normal', headerText: '' };
}

export const NumberingModeSchema = z.enum(['continuous', 'per-chapter']);
export type NumberingMode = z.infer<typeof NumberingModeSchema>;

export const ChoiceStyleSchema = z.enum(['alpha', 'numeric']);
export type ChoiceStyle = z.infer<typeof ChoiceStyleSchema>;

export const DocumentStyleThemeSchema = z.enum([
  'buxiban',
  'magazine',
  'notebook',
  'textbook',
  'academic',
]);
export type DocumentStyleTheme = z.infer<typeof DocumentStyleThemeSchema>;

export const ChapterMetaSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
});
export type ChapterMeta = z.infer<typeof ChapterMetaSchema>;

export const BoardMetaSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
});
export type BoardMeta = z.infer<typeof BoardMetaSchema>;

export const ProjectMetaSchema = z.object({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  id: z.string().min(1),
  name: z.string().min(1),
  subject: SubjectSchema.default('general'),
  enabledPacks: z.array(SubjectPackSchema).default([]),
  layout: LayoutPresetSchema.default('handout'),
  styleTheme: DocumentStyleThemeSchema.default('buxiban'),
  pageSetup: PageSetupSchema.default({}),
  selectedSectionIds: z.array(z.string()).default([]),
  grade: z.number().int().min(7).max(12).optional(),
  stage: z.enum(['junior_high', 'senior_high']).optional(),
  authorCredit: z.string().default(''),
  /** 施測對象（班級名稱，如「801」）；只記班級，不記學生個資（v6 起） */
  audience: z.string().trim().max(40).optional(),
  /** 建立時勾選的歷屆段考題庫章節 id（v6 起） */
  bankUnitIds: z.array(z.string()).optional(),
  choiceStyle: ChoiceStyleSchema.default('alpha'),
  numbering: z
    .object({
      chapter: NumberingModeSchema.default('continuous'),
      example: NumberingModeSchema.default('per-chapter'),
      exercise: NumberingModeSchema.default('per-chapter'),
      figure: NumberingModeSchema.default('per-chapter'),
    })
    .default({}),
  fonts: z
    .object({
      examChinese: z.string().default('DFYuanMedium'),
      examLatin: z.string().default('Times New Roman'),
      solutionChinese: z.string().default('Microsoft JhengHei'),
      zhuyin: z.string().default('DFYuanChuIn'),
    })
    .default({}),
  chapters: z.array(ChapterMetaSchema).default([]),
  boards: z.array(BoardMetaSchema).default([]),
  /** 板書錄音清單（v3 起） */
  recordings: z.array(LessonRecordingMetaSchema).default([]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ProjectMeta = z.infer<typeof ProjectMetaSchema>;

export const RECOMMENDED_PACKS_BY_SUBJECT: Record<Subject, SubjectPack[]> = {
  general: [],
  chinese: ['chinese'],
  english: ['english'],
  math: ['math'],
  science: ['science', 'math'],
  social: ['social'],
};
