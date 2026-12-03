import { describe, expect, it } from 'vitest';
import type { InkPoint } from '@lectern/model';
import { recognizeShape } from './shapeRecognition.js';

describe('recognizeShape', () => {
  it('recognizes a straight line stroke', () => {
    const pts: InkPoint[] = Array.from({ length: 12 }, (_, i) => [i * 10, i * 5, 0.5, i * 16]);
    const shape = recognizeShape(pts);
    expect(shape?.kind).toBe('line');
  });

  it('recognizes a closed circle stroke', () => {
    const pts: InkPoint[] = Array.from({ length: 32 }, (_, i) => {
      const a = (i / 31) * Math.PI * 2;
      return [200 + Math.cos(a) * 50, 200 + Math.sin(a) * 50, 0.5, i * 16];
    });
    const shape = recognizeShape(pts);
    expect(shape?.kind).toBe('circle');
  });
});
