import { z } from 'zod';

export const InkPointSchema = z.tuple([
  z.number(), // x
  z.number(), // y
  z.number().min(0).max(1), // pressure
  z.number().nonnegative(), // timestamp ms
]);
export type InkPoint = z.infer<typeof InkPointSchema>;

export const InkStrokeSchema = z.object({
  points: z.array(InkPointSchema),
  color: z.string().default('#111827'),
  width: z.number().positive().default(3),
  highlighter: z.boolean().default(false),
});
export type InkStroke = z.infer<typeof InkStrokeSchema>;

export const BoardBackgroundSchema = z.object({
  type: z.enum(['blank', 'grid', 'dots', 'lines', 'coordinate', 'handoutBlock']),
  ref: z.string().optional(),
});
export type BoardBackground = z.infer<typeof BoardBackgroundSchema>;

export const SlideLayoutSchema = z.enum([
  'blank',
  'title',
  'twoColumn',
  'textImage',
  'summary',
]);
export type SlideLayout = z.infer<typeof SlideLayoutSchema>;

export const BoardObjectSchema = z.object({
  id: z.string().min(1),
  kind: z.enum([
    'ink',
    'shape',
    'text',
    'math',
    'image',
    'audio',
    'video',
    'geo',
    'solid',
    'revealMask',
  ]),
  x: z.number().default(0),
  y: z.number().default(0),
  width: z.number().optional(),
  height: z.number().optional(),
  rotation: z.number().default(0),
  data: z.record(z.unknown()).default({}),
});
export type BoardObject = z.infer<typeof BoardObjectSchema>;

export const StepActionSchema = z.object({
  objectId: z.string().min(1),
  kind: z.enum(['appear', 'disappear', 'reveal', 'replayInk', 'animateParam', 'cameraTo']),
  params: z.record(z.unknown()).optional(),
});
export type StepAction = z.infer<typeof StepActionSchema>;

export const StepSchema = z.object({
  id: z.string().min(1),
  actions: z.array(StepActionSchema).default([]),
});
export type Step = z.infer<typeof StepSchema>;

export const BoardPageSchema = z.object({
  id: z.string().min(1),
  layout: SlideLayoutSchema.default('blank'),
  notes: z.string().default(''),
  infinite: z.boolean().default(false),
  background: BoardBackgroundSchema.default({ type: 'blank' }),
  objects: z.array(BoardObjectSchema).default([]),
  steps: z.array(StepSchema).default([]),
});
export type BoardPage = z.infer<typeof BoardPageSchema>;

export const BoardSchema = z.object({
  schemaVersion: z.number().int().positive().default(1),
  id: z.string().min(1),
  title: z.string().min(1),
  aspect: z.literal('16:9').default('16:9'),
  pages: z.array(BoardPageSchema).default([]),
});
export type Board = z.infer<typeof BoardSchema>;
