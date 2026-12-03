import { describe, expect, it } from 'vitest';
import { generateSlidesFromChapter } from './interop.js';

describe('@lectern/packs', () => {
  it('generates presentation slides from a chapter doc', () => {
    const board = generateSlidesFromChapter({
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
      ],
    });

    expect(board.pages).toHaveLength(3);
    expect(board.pages[0].layout).toBe('title');
    expect(board.pages[1].notes).toContain('描寫父愛');
  });
});
