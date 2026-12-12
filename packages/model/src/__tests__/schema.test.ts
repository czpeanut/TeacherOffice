import { describe, expect, it } from 'vitest';
import {
  BoardSchema,
  ChapterDocSchema,
  CURRENT_SCHEMA_VERSION,
  isExamLayout,
  isTwoColumnLayout,
  LessonRecordingDataSchema,
  lessonAssetNames,
  migrateProjectMeta,
  ProjectMetaSchema,
} from '../index.js';

describe('zod schemas and migrations', () => {
  it('validates a full ProjectMeta with defaults', () => {
    const now = new Date().toISOString();
    const parsed = ProjectMetaSchema.parse({
      id: 'proj-1',
      name: '高一國文第一次段考',
      subject: 'chinese',
      enabledPacks: ['chinese'],
      createdAt: now,
      updatedAt: now,
    });

    expect(parsed.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(parsed.layout).toBe('handout');
    expect(parsed.numbering.chapter).toBe('continuous');
    expect(parsed.fonts.examChinese).toBe('DFYuanMedium');
  });

  it('validates all-subject ChapterDoc nodes including questionGroup and cloze', () => {
    const doc = ChapterDocSchema.parse({
      id: 'ch-1',
      title: '第一回段考',
      content: [
        {
          type: 'examHeader',
          attrs: {
            schoolName: '臺中一中',
            examTitle: '114上第一次段考',
            subjectLabel: '英文',
            bindingLine: true,
          },
        },
        {
          type: 'questionGroup',
          attrs: { id: 'qg-1', title: '克漏字測驗', keepTogether: true },
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Learning is ' },
                { type: 'cloze', attrs: { answer: 'essential', index: 1, widthCh: 10 } },
                { type: 'text', text: '.' },
              ],
            },
            {
              type: 'exercise',
              attrs: { id: 'ex-1', points: 2 },
              content: [
                {
                  type: 'choices',
                  attrs: {
                    multiple: false,
                    columns: 4,
                    items: [
                      { id: 'a', content: [{ type: 'text', text: 'essential' }], isCorrect: true },
                      { id: 'b', content: [{ type: 'text', text: 'optional' }] },
                    ],
                  },
                },
                {
                  type: 'solution',
                  attrs: { teacherOnly: true, shortAnswer: '(A)' },
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: '語意選 essential' }] }],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(doc.content).toHaveLength(2);
  });

  it('validates Board with slide layout, speaker notes, and reveal step', () => {
    const board = BoardSchema.parse({
      id: 'board-1',
      title: '第一課備課簡報',
      pages: [
        {
          id: 'p-1',
          layout: 'textImage',
          notes: '提醒學生注意作者背景',
          background: { type: 'blank' },
          objects: [
            { id: 'mask-1', kind: 'revealMask', x: 100, y: 120, width: 200, height: 60 },
          ],
          steps: [
            { id: 's-1', actions: [{ objectId: 'mask-1', kind: 'reveal' }] },
          ],
        },
      ],
    });

    expect(board.pages[0].notes).toBe('提醒學生注意作者背景');
    expect(board.pages[0].steps[0].actions[0].kind).toBe('reveal');
  });

  it('migrates legacy v0 project metadata to v1', () => {
    const migrated = migrateProjectMeta({
      id: 'legacy-1',
      name: '舊版數學講義',
    });

    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.subject).toBe('general');
    expect(migrated.enabledPacks).toEqual([]);
  });

  it('rejects newer schemaVersion than supported', () => {
    expect(() =>
      migrateProjectMeta({
        schemaVersion: 999,
        id: 'future-1',
        name: 'Future',
      }),
    ).toThrow(/newer than supported/);
  });

  it('accepts dynamic geometry blocks at top level and inside examples', () => {
    const construction = { version: 1, bbox: [-5, 5, 5, -5], elements: [{ id: 'A', type: 'point', x: 0, y: 0 }] };
    const doc = ChapterDocSchema.parse({
      id: 'ch-geo',
      title: '動態幾何',
      content: [
        { type: 'geoGraph', attrs: { construction, svg: '<svg></svg>', height: 300, caption: '圖 1' } },
        {
          type: 'example',
          attrs: { id: 'ex-geo' },
          content: [{ type: 'geoGraph', attrs: { construction: null } }],
        },
      ],
    });
    const top = doc.content[0] as { attrs: { construction: unknown; caption: string } };
    expect(top.attrs.construction).toEqual(construction);
    expect(top.attrs.caption).toBe('圖 1');
    const inner = (doc.content[1] as { content: Array<{ attrs: { height: number } }> }).content[0];
    expect(inner.attrs.height).toBe(300);
  });

  it('validates rich editable content inside callout boxes', () => {
    const doc = ChapterDocSchema.parse({
      id: 'ch-rich',
      title: '可修改觀念章節',
      content: [
        {
          type: 'callout',
          attrs: { variant: 'concept', title: '乘法公式重點' },
          content: [
            {
              type: 'paragraph',
              attrs: { textAlign: 'left', lineHeight: '1.75', indent: 0 },
              content: [
                {
                  type: 'text',
                  text: '和的平方公式',
                  marks: [{ type: 'textStyle', attrs: { color: '#1e3a8a', fontSize: '14pt' } }],
                },
                { type: 'hardBreak' },
                { type: 'text', text: '展開後共有三項。' },
              ],
            },
            {
              type: 'bulletList',
              content: [{ type: 'listItem', content: [] }],
            },
            {
              type: 'mathBlock',
              attrs: { latex: '(a+b)^2 = a^2 + 2ab + b^2', numbered: false },
            },
            {
              type: 'table',
              content: [{ type: 'tableRow', content: [] }],
            },
          ],
        },
      ],
    });

    expect(doc.content).toHaveLength(1);
    expect(doc.content[0].type).toBe('callout');
  });

  it('maps legacy styleTheme names and defaults selectedSectionIds in migrateProjectMeta', () => {
    const migrated = migrateProjectMeta({
      schemaVersion: 1,
      id: 'legacy-theme-1',
      name: '舊版主題講義',
      subject: 'math',
      styleTheme: 'academic-blue',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    expect(migrated.styleTheme).toBe('textbook');
    expect(migrated.selectedSectionIds).toEqual([]);
  });

  it('migrates v2 projects to v3 with an empty lesson recording list', () => {
    const base = { id: 'p', name: '段考', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const v2 = migrateProjectMeta({ ...base, schemaVersion: 2, pageSetup: { paperSize: 'A4' } });
    expect(v2.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(v2.recordings).toEqual([]);
    const v1 = migrateProjectMeta({ ...base, schemaVersion: 1, layout: 'handout' });
    expect(v1.recordings).toEqual([]);
  });

  it('migrates v3 projects to v4 and accepts the single-column exam layout', () => {
    const base = { id: 'p', name: '段考', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const v3 = migrateProjectMeta({ ...base, schemaVersion: 3, layout: 'exam-a4', recordings: [] });
    expect(v3.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(v3.layout).toBe('exam-a4');
    const single = migrateProjectMeta({ ...base, schemaVersion: 4, layout: 'exam-single' });
    expect(single.layout).toBe('exam-single');
    expect(isExamLayout('exam-single')).toBe(true);
    expect(isTwoColumnLayout('exam-single')).toBe(false);
    expect(isExamLayout('handout')).toBe(false);
  });

  it('migrates v4 projects to v5 and keeps figure imageWidth', () => {
    const base = { id: 'p', name: '段考', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const v4 = migrateProjectMeta({ ...base, schemaVersion: 4, layout: 'exam-single', recordings: [] });
    expect(v4.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(v4.layout).toBe('exam-single');
    const doc = ChapterDocSchema.parse({
      schemaVersion: 1,
      id: 'c',
      title: 't',
      type: 'doc',
      content: [{ type: 'figure', attrs: { kind: 'image', imageDataUrl: 'data:image/webp;base64,AA', imageWidth: 23 } }],
    });
    expect(JSON.stringify(doc)).toContain('"imageWidth":23');
  });

  it('migrates v5 projects to v6 with audience and exercise sourceRef', () => {
    const base = { id: 'p', name: '段考', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const v5 = migrateProjectMeta({ ...base, schemaVersion: 5, layout: 'exam-single', recordings: [] });
    expect(v5.schemaVersion).toBe(6);
    expect(v5.audience).toBeUndefined();
    const v6 = migrateProjectMeta({ ...base, schemaVersion: 6, audience: ' 801 ', bankUnitIds: ['J8-a'] });
    expect(v6.audience).toBe('801');
    expect(v6.bankUnitIds).toEqual(['J8-a']);
    const doc = ChapterDocSchema.parse({
      schemaVersion: 1,
      id: 'c',
      title: 't',
      type: 'doc',
      content: [
        { type: 'exercise', attrs: { id: 'q1', sourceRef: 'oleqs:abc', qtype: 'single_choice' }, content: [] },
        { type: 'example', attrs: { id: 'e1', sourceRef: 'tb:m:1', qtype: 'fill_in' }, content: [] },
      ],
    });
    expect(JSON.stringify(doc)).toContain('"sourceRef":"oleqs:abc"');
    expect(JSON.stringify(doc)).toContain('"qtype":"fill_in"');
  });

  it('keeps solution showDetail and figure mermaidCode attributes', () => {
    const doc = ChapterDocSchema.parse({
      schemaVersion: 1,
      id: 'c',
      title: 't',
      type: 'doc',
      content: [
        {
          type: 'exercise',
          attrs: { id: 'q1' },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '題' }] },
            {
              type: 'solution',
              attrs: { teacherOnly: true, shortAnswer: '(A)', showDetail: false },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '解' }] }],
            },
          ],
        },
        { type: 'figure', attrs: { kind: 'svg', svgMarkup: '<svg/>', mermaidCode: 'flowchart LR\n A-->B' } },
      ],
    });
    const json = JSON.stringify(doc);
    expect(json).toContain('"showDetail":false');
    expect(json).toContain('mermaidCode');
  });

  it('validates lesson recording data and asset names', () => {
    const page = { id: 'pg', objects: [], steps: [] };
    const data = LessonRecordingDataSchema.parse({
      version: 1,
      boardId: 'b1',
      durationMs: 4200,
      initial: { pages: [page], pageIdx: 0, step: null, mode: 'whiteboard' },
      events: [
        { t: 10, k: 'diff', d: { pages: [{ id: 'pg', add: [{ id: 'ink1', kind: 'ink', x: 0, y: 0, data: {} }] }] } },
        { t: 20, k: 'laser', x: 1, y: 2 },
        { t: 30, k: 'step', s: null },
      ],
    });
    expect(data.events).toHaveLength(3);
    expect(() => LessonRecordingDataSchema.parse({ ...data, events: [{ t: 1, k: 'nope' }] })).toThrow();
    expect(lessonAssetNames('x1', 'audio/webm;codecs=opus')).toEqual({
      dataAsset: 'lesson-x1.json',
      audioAsset: 'lesson-x1.webm',
    });
    expect(lessonAssetNames('x1', 'audio/mp4').audioAsset).toBe('lesson-x1.m4a');
    expect(lessonAssetNames('x1').audioAsset).toBeUndefined();
  });

  it('migrates v1 projects to v2 with a page setup derived from the layout', () => {
    const base = { id: 'p', name: '段考', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const b4 = migrateProjectMeta({ ...base, schemaVersion: 1, layout: 'exam-b4' });
    expect(b4.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(b4.pageSetup).toEqual({ paperSize: 'B4', orientation: 'landscape', margin: 'normal', headerText: '' });
    const handout = migrateProjectMeta({ ...base, schemaVersion: 1, layout: 'handout' });
    expect(handout.pageSetup.paperSize).toBe('A4');
    const kept = migrateProjectMeta({
      ...base,
      schemaVersion: 1,
      pageSetup: { paperSize: 'A5', orientation: 'portrait', margin: 'wide', headerText: '第一章' },
    });
    expect(kept.pageSetup.margin).toBe('wide');
    expect(kept.pageSetup.headerText).toBe('第一章');
  });
});
