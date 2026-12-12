import { z } from 'zod';

export const TextMarkSchema = z.object({
  type: z.string(),
  attrs: z.record(z.unknown()).optional(),
});

export const TextNodeSchema = z.object({
  type: z.literal('text'),
  text: z.string(),
  marks: z.array(TextMarkSchema).optional(),
});

export const MathInlineNodeSchema = z.object({
  type: z.literal('mathInline'),
  attrs: z.object({
    latex: z.string(),
    chemistry: z.boolean().optional(),
  }),
});

export const ClozeNodeSchema = z.object({
  type: z.literal('cloze'),
  attrs: z.object({
    answer: z.string(),
    index: z.number().int().positive().optional(),
    widthCh: z.number().positive().optional(),
  }),
});

export const ZhuyinNodeSchema = z.object({
  type: z.literal('zhuyin'),
  attrs: z.object({
    base: z.string(),
    bopomofo: z.string(),
    vertical: z.boolean().optional(),
  }),
});

export const HardBreakNodeSchema = z.object({
  type: z.literal('hardBreak'),
  attrs: z.record(z.unknown()).optional(),
});

export const InlineNodeSchema = z.union([
  TextNodeSchema,
  MathInlineNodeSchema,
  ClozeNodeSchema,
  ZhuyinNodeSchema,
  HardBreakNodeSchema,
]);

export const ParagraphNodeSchema = z.object({
  type: z.literal('paragraph'),
  attrs: z.record(z.unknown()).optional(),
  content: z.array(InlineNodeSchema).optional(),
});

export const SectionHeadingNodeSchema = z.object({
  type: z.enum(['section', 'heading']),
  attrs: z
    .object({
      level: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
      numbered: z.boolean().default(true),
    })
    .passthrough()
    .default({}),
  content: z.array(InlineNodeSchema).optional(),
});

export const ExamHeaderNodeSchema = z.object({
  type: z.literal('examHeader'),
  attrs: z.object({
    schoolName: z.string().default(''),
    examTitle: z.string().default(''),
    subjectLabel: z.string().default(''),
    showStudentFields: z.boolean().default(true),
    showScoreBox: z.boolean().default(true),
    bindingLine: z.boolean().default(false),
  }),
});

export const TitleBarNodeSchema = z.object({
  type: z.literal('titleBar'),
  attrs: z.object({
    unitLabel: z.string().default('單元 1'),
    title: z.string().default(''),
    subtitle: z.string().default(''),
  }),
});

export const SubtitleBarNodeSchema = z.object({
  type: z.literal('subtitleBar'),
  attrs: z.object({
    tag: z.string().default('壹'),
    title: z.string().default(''),
    note: z.string().default(''),
  }),
});

export const MathBlockNodeSchema = z.object({
  type: z.literal('mathBlock'),
  attrs: z.object({
    latex: z.string(),
    numbered: z.boolean().default(false),
    chemistry: z.boolean().optional(),
  }),
});

export const AnswerSpaceNodeSchema = z.object({
  type: z.literal('answerSpace'),
  attrs: z.object({
    mode: z.enum(['lines', 'cm', 'grid-chinese', 'four-line-english']).default('lines'),
    amount: z.number().positive().default(4),
  }),
});

export const FigureNodeSchema = z.object({
  type: z.literal('figure'),
  attrs: z.object({
    kind: z.enum(['image', 'svg', 'solidSnapshot', 'geo', 'labeledMap']),
    assetRef: z.string().optional(),
    svgMarkup: z.string().optional(),
    /** Mermaid 原始碼：有值時編輯器以最新排版重新繪製流程圖 */
    mermaidCode: z.string().optional(),
    imageDataUrl: z.string().optional(),
    caption: z.string().optional(),
    widthPercent: z.number().min(10).max(100).default(60),
    /** 圖片固定寬度（版面百分比）；未設定時依原尺寸、最高 16rem */
    imageWidth: z.number().min(0).max(100).optional(),
    labels: z
      .array(
        z.object({
          id: z.string(),
          x: z.number(),
          y: z.number(),
          text: z.string(),
        }),
      )
      .optional(),
  }),
});

/** 動態幾何（JSXGraph）：construction 為課頁幾何 JSON，svg 為列印用快照 */
export const GeoGraphNodeSchema = z.object({
  type: z.literal('geoGraph'),
  attrs: z.object({
    construction: z.record(z.unknown()).nullable().default(null),
    svg: z.string().default(''),
    height: z.number().positive().default(300),
    caption: z.string().default(''),
  }),
});

export const TableNodeSchema = z.object({
  type: z.literal('table'),
  content: z.array(z.record(z.unknown())).default([]),
});

export const BulletListNodeSchema = z.object({
  type: z.literal('bulletList'),
  attrs: z.record(z.unknown()).optional(),
  content: z.array(z.record(z.unknown())).default([]),
});

export const OrderedListNodeSchema = z.object({
  type: z.literal('orderedList'),
  attrs: z.record(z.unknown()).optional(),
  content: z.array(z.record(z.unknown())).default([]),
});

export const BlockquoteNodeSchema = z.object({
  type: z.literal('blockquote'),
  attrs: z.record(z.unknown()).optional(),
  content: z.array(z.record(z.unknown())).default([]),
});

export const HorizontalRuleNodeSchema = z.object({
  type: z.literal('horizontalRule'),
  attrs: z.record(z.unknown()).optional(),
});

export const ImageBlockNodeSchema = z.object({
  type: z.literal('image'),
  attrs: z.record(z.unknown()).optional(),
});

export const ChoicesNodeSchema = z.object({
  type: z.literal('choices'),
  attrs: z.object({
    multiple: z.boolean().default(false),
    columns: z.union([z.literal(1), z.literal(2), z.literal(4)]).default(1),
    items: z.array(
      z.object({
        id: z.string(),
        text: z.string().optional(),
        content: z.array(InlineNodeSchema).optional(),
        isCorrect: z.boolean().optional(),
      }),
    ),
  }),
});

export const CalloutInnerBlockSchema = z.discriminatedUnion('type', [
  ParagraphNodeSchema,
  BulletListNodeSchema,
  OrderedListNodeSchema,
  BlockquoteNodeSchema,
  HorizontalRuleNodeSchema,
  MathBlockNodeSchema,
  TableNodeSchema,
  FigureNodeSchema,
  GeoGraphNodeSchema,
  ImageBlockNodeSchema,
]);

export const CalloutNodeSchema = z.object({
  type: z.literal('callout'),
  attrs: z.object({
    variant: z.enum(['concept', 'keypoint', 'formula', 'warning', 'classical-note']).default('concept'),
    title: z.string().optional(),
  }),
  content: z.array(CalloutInnerBlockSchema).default([]),
});

export const PageBreakNodeSchema = z.object({
  type: z.literal('pageBreak'),
});

// Forward declaration for recursive blocks (example, exercise, questionGroup, solution)
export interface BlockNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: unknown[];
}

export const SolutionInnerBlockSchema = z.discriminatedUnion('type', [
  ParagraphNodeSchema,
  BulletListNodeSchema,
  OrderedListNodeSchema,
  BlockquoteNodeSchema,
  HorizontalRuleNodeSchema,
  MathBlockNodeSchema,
  TableNodeSchema,
  FigureNodeSchema,
  GeoGraphNodeSchema,
  ImageBlockNodeSchema,
  CalloutNodeSchema,
]);

export const SolutionNodeSchema = z.object({
  type: z.literal('solution'),
  attrs: z.object({
    teacherOnly: z.literal(true).default(true),
    shortAnswer: z.string().optional(),
    /** false：教師版只顯示簡答；未設定（舊資料）時顯示完整詳解 */
    showDetail: z.boolean().optional(),
  }),
  content: z.array(SolutionInnerBlockSchema).default([]),
});

export const QuestionInnerBlockSchema = z.union([
  ParagraphNodeSchema,
  BulletListNodeSchema,
  OrderedListNodeSchema,
  BlockquoteNodeSchema,
  HorizontalRuleNodeSchema,
  MathBlockNodeSchema,
  TableNodeSchema,
  ChoicesNodeSchema,
  FigureNodeSchema,
  GeoGraphNodeSchema,
  ImageBlockNodeSchema,
  CalloutNodeSchema,
  AnswerSpaceNodeSchema,
  SolutionNodeSchema,
]);

export const ExampleNodeSchema = z.object({
  type: z.literal('example'),
  attrs: z.object({
    id: z.string().min(1),
    title: z.string().optional(),
    /** 題目來源（oleqs:<題號>／tb:<模組>:<題號>），供班級練習紀錄比對（v6 起） */
    sourceRef: z.string().optional(),
    /** 題型（single_choice、fill_in…）（v6 起） */
    qtype: z.string().optional(),
  }),
  content: z.array(QuestionInnerBlockSchema).default([]),
});

export const ExerciseNodeSchema = z.object({
  type: z.literal('exercise'),
  attrs: z.object({
    id: z.string().min(1),
    points: z.number().nonnegative().optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    tags: z.array(z.string()).optional(),
    sourceRef: z.string().optional(),
    qtype: z.string().optional(),
  }),
  content: z.array(QuestionInnerBlockSchema).default([]),
});

export const QuestionGroupNodeSchema = z.object({
  type: z.literal('questionGroup'),
  attrs: z.object({
    id: z.string().min(1),
    title: z.string().optional(),
    keepTogether: z.boolean().default(true),
  }),
  content: z
    .array(z.union([ParagraphNodeSchema, FigureNodeSchema, ExerciseNodeSchema]))
    .default([]),
});

export const TopLevelBlockSchema = z.union([
  ExamHeaderNodeSchema,
  TitleBarNodeSchema,
  SubtitleBarNodeSchema,
  SectionHeadingNodeSchema,
  ParagraphNodeSchema,
  BulletListNodeSchema,
  OrderedListNodeSchema,
  BlockquoteNodeSchema,
  HorizontalRuleNodeSchema,
  MathBlockNodeSchema,
  ExampleNodeSchema,
  ExerciseNodeSchema,
  QuestionGroupNodeSchema,
  CalloutNodeSchema,
  FigureNodeSchema,
  GeoGraphNodeSchema,
  ImageBlockNodeSchema,
  TableNodeSchema,
  AnswerSpaceNodeSchema,
  PageBreakNodeSchema,
]);
export type TopLevelBlock = z.infer<typeof TopLevelBlockSchema>;

export const ChapterDocSchema = z.object({
  schemaVersion: z.number().int().positive().default(1),
  id: z.string().min(1),
  title: z.string().min(1),
  type: z.literal('doc').default('doc'),
  content: z.array(TopLevelBlockSchema).default([]),
});
export type ChapterDoc = z.infer<typeof ChapterDocSchema>;
