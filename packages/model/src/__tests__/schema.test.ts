import { describe, expect, it } from 'vitest';
import {
  BoardSchema,
  ChapterDocSchema,
  CURRENT_SCHEMA_VERSION,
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

    expect(migrated.schemaVersion).toBe(1);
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
});
