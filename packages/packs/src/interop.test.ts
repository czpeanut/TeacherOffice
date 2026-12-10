import { describe, expect, it } from 'vitest';
import type { ChapterDoc } from '@lectern/model';
import { generateSlidesFromChapter, splitDisplayMathRows } from './interop.js';
import { htmlToTipTapContent } from './docxImport.js';
import { drawRandomQuestions, oleqsQuestionToTipTapNode } from './oleqsClient.js';

describe('@lectern/packs', () => {
  it('generates presentation slides with concept titles and examples by default, and optional concept content', () => {
    const sampleChapter: ChapterDoc = {
      schemaVersion: 1,
      id: 'ch-1',
      title: '第一課：背影',
      type: 'doc',
      content: [
        {
          type: 'callout',
          attrs: { variant: 'keypoint', title: '文章主旨' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '描寫父愛' }] }],
        },
        {
          type: 'example',
          attrs: { id: 'ex-1' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '分析寫作手法' }] }],
        },
        {
          type: 'exercise',
          attrs: { id: 'q-1' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '課後練習題' }] }],
        },
      ],
    };

    const titleOnlyBoard = generateSlidesFromChapter(sampleChapter);
    expect(titleOnlyBoard.pages).toHaveLength(3);
    expect(titleOnlyBoard.pages[0].layout).toBe('title');
    const titleOnlyTexts = titleOnlyBoard.pages[1].objects.filter((o) => o.kind === 'text');
    expect(titleOnlyTexts.some((o) => (o.data as { text: string }).text.includes('描寫父愛'))).toBe(false);
    expect(titleOnlyBoard.pages[1].notes).toContain('描寫父愛');

    const withContentBoard = generateSlidesFromChapter(sampleChapter, {
      includeConceptContent: true,
    });
    expect(withContentBoard.pages).toHaveLength(3);
    const withContentTexts = withContentBoard.pages[1].objects.filter((o) => o.kind === 'text');
    expect(withContentTexts.some((o) => (o.data as { text: string }).text.includes('描寫父愛'))).toBe(true);
  });

  it('converts rich Word HTML into TipTap blocks preserving headings, formatting, and tables', () => {
    const html = `
      <h1>第一次段考</h1>
      <p>請選出<strong>正確</strong>答案與<u>關鍵字</u>。</p>
      <table><tr><th>題號</th><th>配分</th></tr><tr><td>1</td><td>5</td></tr></table>
    `;
    const blocks = htmlToTipTapContent(html);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].type).toBe('heading');
    expect(blocks[1].type).toBe('paragraph');
    expect(blocks[2].type).toBe('table');
  });

  it('converts OLE-QS question with inline math and draws random questions', () => {
    const node = oleqsQuestionToTipTapNode({
      id: 'q1',
      type: 'single',
      stem: '計算 $1 + 1$ 的值？',
      options: [
        { label: 'A', content: '1' },
        { label: 'B', content: '2' },
      ],
      answer: ['B'],
    });
    expect(node.type).toBe('exercise');
    const drawn = drawRandomQuestions([1, 2, 3, 4, 5], 3);
    expect(drawn).toHaveLength(3);
  });

  it('converts legacy Mermaid callouts into SVG image slides when includeConceptContent is true', () => {
    const doc: ChapterDoc = {
      schemaVersion: 1,
      id: 'ch-mm',
      title: '聲音三要素',
      type: 'doc',
      content: [
        {
          type: 'callout',
          attrs: { variant: 'keypoint', title: '圖 1-2-2：聲音三要素與決定因素心智圖' },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: "%%{init: {'flowchart': {'nodeSpacing': 14}}}%%" }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'S[聲音三要素] --> L[響度：大小聲]' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'S --> P[音調：高低音]' }] },
          ],
        },
      ],
    };
    const board = generateSlidesFromChapter(doc, { includeConceptContent: true });
    const imgObj = board.pages[1].objects.find((o) => o.kind === 'image');
    expect(imgObj).toBeDefined();
    expect(String((imgObj?.data as { src?: string })?.src)).toContain('data:image/svg+xml');
  });
  it('splits aligned display math into rows', () => {
    expect(splitDisplayMathRows('\\begin{aligned} a &= (x+1)^2 \\\\ &= x^2+2x+1 \\end{aligned}')).toEqual([
      'a = (x+1)^2',
      '= x^2+2x+1',
    ]);
    expect(splitDisplayMathRows('x^2')).toEqual(['x^2']);
  });

  it('turns solution lines into appear steps on example slides', () => {
    const doc: ChapterDoc = {
      schemaVersion: 1,
      id: 'ch-sol',
      title: '乘法公式',
      type: 'doc',
      content: [
        {
          type: 'example',
          attrs: { id: 'ex-1' },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '比較大小' }] },
            {
              type: 'solution',
              attrs: { teacherOnly: true, shortAnswer: '(B)' },
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: '利用乘法公式' }] },
                {
                  type: 'mathBlock',
                  attrs: { latex: '\\begin{aligned} a &= 2022^2-4 \\\\ b &= 2022^2 \\end{aligned}', numbered: false },
                },
              ],
            },
          ],
        },
      ],
    };
    const page = generateSlidesFromChapter(doc).pages[1];
    expect(page.steps).toHaveLength(4);
    const texts = page.steps.map((step) => {
      const obj = page.objects.find((o) => o.id === step.actions[0].objectId);
      expect(step.actions[0].kind).toBe('appear');
      return String(obj?.data.text);
    });
    expect(texts).toEqual(['利用乘法公式', '$a = 2022^2-4$', '$b = 2022^2$', '答：(B)']);
    const plain = generateSlidesFromChapter(doc, { revealSolutionSteps: false }).pages[1];
    expect(plain.steps).toHaveLength(0);
  });
});
