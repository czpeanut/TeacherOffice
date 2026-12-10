import { describe, expect, it } from 'vitest';
import type { BoardObject, BoardPage } from '@lectern/model';
import {
  buildInkTimeline,
  computeStepView,
  moveStep,
  removeObjectFromPage,
  strokeTimes,
  visiblePointCount,
} from './steps.js';

const obj = (id: string, kind: BoardObject['kind'] = 'text', data: Record<string, unknown> = {}): BoardObject => ({
  id,
  kind,
  x: 0,
  y: 0,
  rotation: 0,
  data,
});

const page = (objects: BoardObject[], steps: Array<Array<[string, 'appear' | 'disappear' | 'reveal' | 'replayInk']>>): BoardPage => ({
  id: 'p',
  layout: 'blank',
  notes: '',
  infinite: false,
  background: { type: 'blank' },
  objects,
  steps: steps.map((actions, i) => ({ id: `s${i}`, actions: actions.map(([objectId, kind]) => ({ objectId, kind })) })),
});

describe('computeStepView', () => {
  const p = page([obj('title'), obj('a'), obj('mask', 'revealMask'), obj('hint'), obj('ink', 'ink')], [
    [['a', 'appear']],
    [['mask', 'reveal'], ['hint', 'disappear']],
    [['ink', 'replayInk']],
  ]);

  it('draws everything while editing', () => {
    expect(computeStepView(p, null).hidden.size).toBe(0);
  });

  it('starts with appearing and replayed objects hidden, masks and disappearing objects shown', () => {
    expect([...computeStepView(p, 0).hidden].sort()).toEqual(['a', 'ink']);
  });

  it('applies steps in order', () => {
    expect([...computeStepView(p, 1).hidden].sort()).toEqual(['ink']);
    expect([...computeStepView(p, 2).hidden].sort()).toEqual(['hint', 'ink', 'mask']);
    const last = computeStepView(p, 3);
    expect([...last.hidden].sort()).toEqual(['hint', 'mask']);
    expect(last.replayedAt.get('ink')).toBe(2);
  });

  it('clamps the executed count', () => {
    expect(computeStepView(p, 99).hidden).toEqual(computeStepView(p, 3).hidden);
  });
});

describe('step editing helpers', () => {
  it('removes an object with its actions and drops empty steps', () => {
    const p = page([obj('a'), obj('b')], [[['a', 'appear']], [['a', 'disappear'], ['b', 'appear']]]);
    const next = removeObjectFromPage(p, 'a');
    expect(next.objects.map((o) => o.id)).toEqual(['b']);
    expect(next.steps).toEqual([{ id: 's1', actions: [{ objectId: 'b', kind: 'appear' }] }]);
  });

  it('reorders steps', () => {
    const p = page([obj('a'), obj('b')], [[['a', 'appear']], [['b', 'appear']]]);
    expect(moveStep(p, 1, -1).steps.map((s) => s.id)).toEqual(['s1', 's0']);
    expect(moveStep(p, 0, -1)).toBe(p);
  });
});

describe('ink replay timeline', () => {
  it('uses point timestamps, shortens long pauses and synthesises missing ones', () => {
    expect(strokeTimes([[0, 0, 0.5, 1000], [1, 1, 0.5, 1016], [2, 2, 0.5, 5000]])).toEqual([0, 16, 136]);
    expect(strokeTimes([[0, 0, 0.5, 0], [1, 1, 0.5, 0]])).toEqual([0, 8]);
  });

  it('plays strokes one after another', () => {
    const t = buildInkTimeline([
      obj('i1', 'ink', { points: [[0, 0, 0.5, 0], [1, 1, 0.5, 100]] }),
      obj('txt'),
      obj('i2', 'ink', { points: [[0, 0, 0.5, 0], [1, 1, 0.5, 50]] }),
    ]);
    expect(t.entries.map((e) => [e.id, e.start, e.duration])).toEqual([
      ['i1', 0, 100],
      ['i2', 260, 50],
    ]);
    expect(t.total).toBe(310);
    expect(visiblePointCount(t.entries[1].times, -1)).toBe(0);
    expect(visiblePointCount(t.entries[1].times, 10)).toBe(1);
    expect(visiblePointCount(t.entries[1].times, 50)).toBe(2);
  });
});
