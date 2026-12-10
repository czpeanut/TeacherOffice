import type { BoardObject, BoardPage, InkPoint, StepAction } from '@lectern/model';

export type StepKind = StepAction['kind'];

/** Teacher-facing names of the step actions the board supports. */
export const STEP_KIND_LABELS: Partial<Record<StepKind, string>> = {
  appear: '出現',
  disappear: '消失',
  reveal: '揭開遮罩',
  replayInk: '重播筆跡',
};

export interface StepView {
  /** Objects not drawn at this point of the presentation. */
  hidden: Set<string>;
  /** Ink objects whose replay was triggered, mapped to the step that triggered it (0-based). */
  replayedAt: Map<string, number>;
}

/**
 * Visibility of every object after `executed` steps (0 = before the first step).
 * `null` means editing: everything is drawn.
 *
 * An object's starting state follows its first action: objects that later appear or replay start
 * hidden; masks that are later revealed and objects that later disappear start visible.
 */
export function computeStepView(page: BoardPage, executed: number | null): StepView {
  const hidden = new Set<string>();
  const replayedAt = new Map<string, number>();
  if (executed === null) return { hidden, replayedAt };

  const seen = new Set<string>();
  page.steps.forEach((step) => {
    for (const action of step.actions) {
      if (seen.has(action.objectId)) continue;
      seen.add(action.objectId);
      if (action.kind === 'appear' || action.kind === 'replayInk') hidden.add(action.objectId);
    }
  });

  const count = Math.max(0, Math.min(executed, page.steps.length));
  for (let i = 0; i < count; i += 1) {
    for (const action of page.steps[i].actions) {
      if (action.kind === 'appear') hidden.delete(action.objectId);
      else if (action.kind === 'disappear' || action.kind === 'reveal') hidden.add(action.objectId);
      else if (action.kind === 'replayInk') {
        hidden.delete(action.objectId);
        replayedAt.set(action.objectId, i);
      }
    }
  }
  return { hidden, replayedAt };
}

/** Removes an object and every step action that targets it; steps left empty are dropped. */
export function removeObjectFromPage(page: BoardPage, objectId: string): BoardPage {
  return {
    ...page,
    objects: page.objects.filter((o) => o.id !== objectId),
    steps: page.steps
      .map((s) => ({ ...s, actions: s.actions.filter((a) => a.objectId !== objectId) }))
      .filter((s) => s.actions.length > 0),
  };
}

/** Moves step `index` by `delta` positions (clamped). */
export function moveStep(page: BoardPage, index: number, delta: number): BoardPage {
  const target = Math.max(0, Math.min(page.steps.length - 1, index + delta));
  if (target === index) return page;
  const steps = [...page.steps];
  const [step] = steps.splice(index, 1);
  steps.splice(target, 0, step);
  return { ...page, steps };
}

/** Action kinds that make sense for an object. */
export function stepKindsFor(obj: BoardObject): StepKind[] {
  if (obj.kind === 'revealMask') return ['reveal', 'appear'];
  if (obj.kind === 'ink') return ['replayInk', 'appear', 'disappear'];
  return ['appear', 'disappear'];
}

/** Short teacher-facing description of an object, for the step list. */
export function describeObject(obj: BoardObject | undefined): string {
  if (!obj) return '（已刪除的物件）';
  const clip = (s: string, n = 10) => (s.length > n ? `${s.slice(0, n)}…` : s);
  switch (obj.kind) {
    case 'text':
      return `文字「${clip(String(obj.data.text ?? '').replace(/\$/g, ''))}」`;
    case 'math':
      return `公式 ${clip(String(obj.data.latex ?? ''), 14)}`;
    case 'ink':
      return '筆跡';
    case 'shape':
      return `圖形（${String(obj.data.kind ?? '')}）`;
    case 'revealMask':
      return `遮罩「${clip(String(obj.data.label ?? ''))}」`;
    case 'image':
      return '圖片';
    case 'geo':
      return '動態幾何';
    default:
      return obj.kind;
  }
}

// ---------------------------------------------------------------------------------------------
// Ink replay timeline

export interface InkTimelineEntry {
  id: string;
  /** Start of this stroke on the replay clock, in ms. */
  start: number;
  duration: number;
  /** Time of each point relative to the stroke start, in ms. */
  times: number[];
}

export interface InkTimeline {
  entries: InkTimelineEntry[];
  total: number;
}

const STROKE_GAP_MS = 160;
const MAX_POINT_GAP_MS = 120;
const FALLBACK_POINT_MS = 8;

/** Per-point times of one stroke; long pauses are shortened, missing timestamps are synthesised. */
export function strokeTimes(points: InkPoint[]): number[] {
  const times: number[] = [];
  let t = 0;
  for (let i = 0; i < points.length; i += 1) {
    if (i > 0) {
      const dt = points[i][3] - points[i - 1][3];
      t += dt > 0 ? Math.min(dt, MAX_POINT_GAP_MS) : FALLBACK_POINT_MS;
    }
    times.push(t);
  }
  return times;
}

/** Sequential timeline of the given ink objects, in drawing order. */
export function buildInkTimeline(objects: BoardObject[]): InkTimeline {
  const entries: InkTimelineEntry[] = [];
  let clock = 0;
  for (const obj of objects) {
    if (obj.kind !== 'ink') continue;
    const points = (obj.data.points as InkPoint[] | undefined) ?? [];
    if (points.length === 0) continue;
    const times = strokeTimes(points);
    const duration = times[times.length - 1];
    entries.push({ id: obj.id, start: clock, duration, times });
    clock += duration + STROKE_GAP_MS;
  }
  return { entries, total: Math.max(0, clock - STROKE_GAP_MS) };
}

/** Number of points of a stroke drawn `elapsed` ms after the stroke started (0 = not started). */
export function visiblePointCount(times: number[], elapsed: number): number {
  if (elapsed < 0) return 0;
  let n = 0;
  while (n < times.length && times[n] <= elapsed) n += 1;
  return n;
}
