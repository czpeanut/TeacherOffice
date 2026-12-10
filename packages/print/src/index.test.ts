import { describe, expect, it } from 'vitest';
import { ProjectMetaSchema, type ChapterDoc } from '@lectern/model';
import { renderNodeToHtml, renderProjectToPrintHtml } from './index.js';

describe('@lectern/print', () => {
  const now = new Date().toISOString();
  const project = ProjectMetaSchema.parse({
    id: 'p1',
    name: '高一數學段考',
    authorCredit: '群翊數學 編製',
    createdAt: now,
    updatedAt: now,
  });

  const chapters: ChapterDoc[] = [
    {
      schemaVersion: 1,
      id: 'ch-1',
      title: '第一章',
      type: 'doc',
      content: [
        {
          type: 'exercise',
          attrs: { id: 'q-1', points: 5 },
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: '已知 ' },
                { type: 'cloze', attrs: { answer: '平行' } },
              ],
            },
            {
              type: 'solution',
              attrs: { teacherOnly: true, shortAnswer: '平行' },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '兩線不相交' }] }],
            },
          ],
        },
      ],
    },
  ];

  it('hides solutions in student edition and shows them in teacher edition', () => {
    const studentHtml = renderProjectToPrintHtml(project, chapters, { edition: 'student' });
    expect(studentHtml).not.toContain('兩線不相交');
    expect(studentHtml).toContain('cloze-blank');

    const teacherHtml = renderProjectToPrintHtml(project, chapters, { edition: 'teacher' });
    expect(teacherHtml).toContain('兩線不相交');
    expect(teacherHtml).toContain('cloze-answer');
  });

  it('generates independent answer-sheet edition', () => {
    const sheetHtml = renderProjectToPrintHtml(project, chapters, { edition: 'answer-sheet' });
    expect(sheetHtml).toContain('獨立簡答表');
    expect(sheetHtml).toContain('第 1 題');
    expect(sheetHtml).toContain('平行');
  });

  it('prints dynamic geometry as its SVG snapshot with a KaTeX caption', () => {
    const html = renderNodeToHtml(
      {
        type: 'geoGraph',
        attrs: { svg: '<svg width="400" height="300"><circle r="3"/></svg>', height: 280, caption: '圖：$\\angle ACB$' },
      },
      { edition: 'student' },
      { example: 0, exercise: 0 },
    );
    expect(html).toContain('<svg style="width:100%;height:100%;" width="400"');
    expect(html).toContain('height:280px');
    expect(html).toContain('katex');
    expect(html).not.toContain('$');
  });

  it('renders leading header rows as <thead> so split tables repeat their header', () => {
    const cell = (type: string, text: string) => ({
      type,
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });
    const html = renderNodeToHtml(
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [cell('tableHeader', '題號'), cell('tableHeader', '答案')] },
          { type: 'tableRow', content: [cell('tableCell', '1'), cell('tableCell', 'A')] },
        ],
      },
      { edition: 'student' },
      { example: 0, exercise: 0 },
    );
    expect(html).toMatch(/<thead><tr>.*題號.*<\/tr><\/thead><tbody><tr>.*>1<.*<\/tr><\/tbody>/);
  });
});
