import { describe, expect, it } from 'vitest';
import { LessonRecordingDataSchema, type BoardObject, type BoardPage } from '@lectern/model';
import {
  applyPagesDiff,
  diffPages,
  inkDrawDuration,
  LessonRecorder,
  LessonTimeline,
  pickAudioMimeType,
} from './lessonRecording.js';

const page = (id: string, objects: BoardObject[] = []): BoardPage => ({
  id,
  layout: 'blank',
  notes: '',
  infinite: false,
  background: { type: 'blank' },
  objects,
  steps: [],
});
const ink = (id: string, t0 = 1000): BoardObject => ({
  id,
  kind: 'ink',
  x: 0,
  y: 0,
  rotation: 0,
  data: { points: [[0, 0, 0.5, t0], [10, 10, 0.5, t0 + 50], [20, 20, 0.5, t0 + 100]] },
});
const text = (id: string, s: string): BoardObject => ({ id, kind: 'text', x: 1, y: 2, rotation: 0, data: { text: s } });

describe('page diffs', () => {
  it('captures adds, updates, removes, meta and page order, and applies them back', () => {
    const t1 = text('t1', 'a');
    const p1 = page('p1', [t1, ink('i1')]);
    const prev = [p1, page('p2')];
    const next = [
      page('p3'),
      { ...p1, objects: [{ ...t1, data: { text: 'b' } }, ink('i2')], background: { type: 'grid' as const } },
    ];
    const d = diffPages(prev, next)!;
    expect(d.order).toEqual(['p3', 'p1']);
    expect(d.newPages?.map((p) => p.id)).toEqual(['p3']);
    expect(d.pages?.[0]).toMatchObject({ id: 'p1', remove: ['i1'], meta: { background: { type: 'grid' } } });
    expect(d.pages?.[0].add?.map((o) => o.id)).toEqual(['i2']);
    expect(applyPagesDiff(prev, d)).toEqual(next);
    expect(diffPages(prev, prev)).toBeNull();
    expect(diffPages(prev, [...prev])).toBeNull();
  });

  it('treats updates of unknown objects as adds', () => {
    const out = applyPagesDiff([page('p1')], { pages: [{ id: 'p1', update: [text('x', 'y')] }] });
    expect(out[0].objects.map((o) => o.id)).toEqual(['x']);
  });
});

describe('lesson recorder and timeline', () => {
  it('records events, back-dates strokes to when writing began, and replays state over time', () => {
    const p0 = [page('p1')];
    const rec = new LessonRecorder('b1', { pages: p0, pageIdx: 0, step: null, mode: 'whiteboard' }, 0);
    const p1 = [{ ...p0[0], objects: [ink('i1')] }];
    rec.pages(p0, p1, 1000); // 筆跡 100ms，事件時間提前到 900
    rec.laser({ x: 5, y: 6 }, 1500);
    rec.laser({ x: 7, y: 8 }, 1510); // 節流忽略
    rec.laser(null, 1600);
    rec.pause(2000);
    rec.laser({ x: 1, y: 1 }, 2500); // 暫停中不錄雷射
    rec.resume(5000);
    const p2 = [...p1, page('p2')];
    rec.pages(p1, p2, 5500);
    rec.page(1, 5600);
    const data = LessonRecordingDataSchema.parse(rec.finish(6000));
    expect(data.durationMs).toBe(3000);
    expect(data.events.map((e) => [e.k, e.t])).toEqual([
      ['diff', 900],
      ['laser', 1500],
      ['laser', 1600],
      ['diff', 2500],
      ['page', 2600],
    ]);

    const tl = new LessonTimeline(data);
    expect(tl.stateAt(0).pages[0].objects).toHaveLength(0);
    const s1 = tl.stateAt(1550);
    expect(s1.pages[0].objects.map((o) => o.id)).toEqual(['i1']);
    expect(s1.inkStartedAt.get('i1')).toBe(900);
    expect(s1.laser).toEqual({ x: 5, y: 6 });
    expect(tl.stateAt(1700).laser).toBeNull();
    const end = tl.stateAt(3000);
    expect(end.pages).toHaveLength(2);
    expect(end.pageIdx).toBe(1);
    // 倒轉從頭重算
    expect(tl.stateAt(100).pages[0].objects).toHaveLength(0);
  });

  it('measures stroke duration and picks an audio format', () => {
    expect(inkDrawDuration(ink('a'))).toBe(100);
    expect(inkDrawDuration(text('t', 'x'))).toBe(0);
    expect(pickAudioMimeType((t) => t === 'audio/mp4')).toBe('audio/mp4');
    expect(pickAudioMimeType(() => false)).toBeUndefined();
  });
});
