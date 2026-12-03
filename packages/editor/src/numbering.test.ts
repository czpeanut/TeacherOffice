import { describe, expect, it } from 'vitest';
import { computeBlockNumbers } from './numbering.js';

describe('computeBlockNumbers', () => {
  it('computes sequential numbers with optional chapter offsets', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'example', attrs: { id: 'ex-1' } },
        {
          type: 'questionGroup',
          attrs: { id: 'qg-1' },
          content: [
            { type: 'exercise', attrs: { id: 'q-1' } },
            { type: 'exercise', attrs: { id: 'q-2' } },
          ],
        },
        { type: 'figure', attrs: { id: 'fig-1' } },
      ],
    };

    const res = computeBlockNumbers(doc, { example: 2, exercise: 5, figure: 0 });
    expect(res.examples['ex-1']).toBe(3);
    expect(res.exercises['q-1']).toBe(6);
    expect(res.exercises['q-2']).toBe(7);
    expect(res.figures['fig-1']).toBe(1);
  });
});
