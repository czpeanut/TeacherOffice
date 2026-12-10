import type {
  BoardObject,
  BoardPage,
  InkPoint,
  LessonEvent,
  LessonMode,
  LessonRecordingData,
  PageDiff,
  PagesDiff,
} from '@lectern/model';
import { RecordingClock } from './recording.js';
import { strokeTimes } from './steps.js';

// ---------- 頁面差異 ----------

const PAGE_META_KEYS = ['layout', 'notes', 'infinite', 'background', 'steps'] as const;

/** 比較兩份 pages（不可變更新，未變動者參照相同），回傳最小差異；無變動回傳 null */
export function diffPages(prev: BoardPage[], next: BoardPage[]): PagesDiff | null {
  if (prev === next) return null;
  const diff: PagesDiff = {};
  const prevById = new Map(prev.map((p) => [p.id, p]));
  const orderChanged = prev.length !== next.length || prev.some((p, i) => p.id !== next[i]?.id);
  if (orderChanged) diff.order = next.map((p) => p.id);
  const newPages = next.filter((p) => !prevById.has(p.id));
  if (newPages.length) diff.newPages = newPages;

  const pageDiffs: PageDiff[] = [];
  for (const page of next) {
    const before = prevById.get(page.id);
    if (!before || before === page) continue;
    const pd: PageDiff = { id: page.id };
    if (before.objects !== page.objects) {
      const beforeObjs = new Map(before.objects.map((o) => [o.id, o]));
      const nextIds = new Set(page.objects.map((o) => o.id));
      const add: BoardObject[] = [];
      const update: BoardObject[] = [];
      for (const obj of page.objects) {
        const old = beforeObjs.get(obj.id);
        if (!old) add.push(obj);
        else if (old !== obj) update.push(obj);
      }
      const remove = before.objects.filter((o) => !nextIds.has(o.id)).map((o) => o.id);
      if (add.length) pd.add = add;
      if (update.length) pd.update = update;
      if (remove.length) pd.remove = remove;
    }
    const meta: NonNullable<PageDiff['meta']> = {};
    for (const key of PAGE_META_KEYS) {
      if (before[key] !== page[key]) (meta as Record<string, unknown>)[key] = page[key];
    }
    if (Object.keys(meta).length) pd.meta = meta;
    if (pd.add || pd.update || pd.remove || pd.meta) pageDiffs.push(pd);
  }
  if (pageDiffs.length) diff.pages = pageDiffs;
  return diff.order || diff.newPages || diff.pages ? diff : null;
}

/** 套用差異（對未知物件的 update 視為新增，確保暫停期間的變更不致失序） */
export function applyPagesDiff(pages: BoardPage[], diff: PagesDiff): BoardPage[] {
  let result = pages;
  if (diff.pages?.length) {
    const byId = new Map(diff.pages.map((d) => [d.id, d]));
    result = result.map((page) => {
      const pd = byId.get(page.id);
      if (!pd) return page;
      let objects = page.objects;
      if (pd.remove?.length) {
        const removed = new Set(pd.remove);
        objects = objects.filter((o) => !removed.has(o.id));
      }
      if (pd.update?.length) {
        const updates = new Map(pd.update.map((o) => [o.id, o]));
        const seen = new Set<string>();
        objects = objects.map((o) => {
          const u = updates.get(o.id);
          if (!u) return o;
          seen.add(o.id);
          return u;
        });
        const missing = pd.update.filter((o) => !seen.has(o.id));
        if (missing.length) objects = [...objects, ...missing];
      }
      if (pd.add?.length) {
        const existing = new Set(objects.map((o) => o.id));
        objects = [...objects, ...pd.add.filter((o) => !existing.has(o.id))];
      }
      return { ...page, ...(pd.meta ?? {}), objects };
    });
  }
  if (diff.order) {
    const byId = new Map(result.map((p) => [p.id, p]));
    for (const p of diff.newPages ?? []) byId.set(p.id, p);
    result = diff.order.map((id) => byId.get(id)).filter((p): p is BoardPage => Boolean(p));
  } else if (diff.newPages?.length) {
    result = [...result, ...diff.newPages];
  }
  return result;
}

/** 物件為筆跡時，其畫線所需時間（毫秒，依點的時間戳記） */
export function inkDrawDuration(obj: BoardObject): number {
  if (obj.kind !== 'ink') return 0;
  const points = (obj.data.points as InkPoint[] | undefined) ?? [];
  const times = strokeTimes(points);
  return times.length ? times[times.length - 1] : 0;
}

// ---------- 錄製 ----------

export interface LessonSnapshot {
  pages: BoardPage[];
  pageIdx: number;
  step: number | null;
  mode: LessonMode;
}

const LASER_INTERVAL_MS = 40;

/** 收集白板事件（時間不含暫停）；音訊由 startAudioCapture 另外錄 */
export class LessonRecorder {
  private readonly clock: RecordingClock;
  private readonly events: LessonEvent[] = [];
  private lastT = 0;
  private lastLaserAt = -Infinity;
  private laserVisible = false;
  private paused = false;

  constructor(
    private readonly boardId: string,
    private readonly initial: LessonSnapshot,
    now: number,
  ) {
    this.clock = new RecordingClock(now);
  }

  private stamp(now: number, earlier = 0): number {
    const t = Math.max(this.lastT, this.clock.elapsed(now) - earlier);
    this.lastT = t;
    return Math.round(t);
  }

  isPaused() {
    return this.paused;
  }

  elapsed(now: number) {
    return this.clock.elapsed(now);
  }

  pause(now: number) {
    this.paused = true;
    this.clock.pause(now);
  }

  resume(now: number) {
    this.paused = false;
    this.clock.resume(now);
  }

  /** 白板內容變更；新增筆跡的事件時間提前到開始書寫時，重播時逐點畫出 */
  pages(prev: BoardPage[], next: BoardPage[], now: number) {
    const d = diffPages(prev, next);
    if (!d) return;
    let earlier = 0;
    const onlyInkAdds =
      !d.order && !d.newPages && d.pages?.length === 1 && !d.pages[0].remove && !d.pages[0].update && !d.pages[0].meta;
    if (onlyInkAdds) earlier = Math.max(0, ...(d.pages![0].add ?? []).map(inkDrawDuration));
    this.events.push({ t: this.stamp(now, earlier), k: 'diff', d });
  }

  page(i: number, now: number) {
    this.events.push({ t: this.stamp(now), k: 'page', i });
  }

  step(s: number | null, now: number) {
    this.events.push({ t: this.stamp(now), k: 'step', s });
  }

  mode(m: LessonMode, now: number) {
    this.events.push({ t: this.stamp(now), k: 'mode', m });
  }

  reveal(id: string, now: number) {
    this.events.push({ t: this.stamp(now), k: 'reveal', id });
  }

  resetMasks(now: number) {
    this.events.push({ t: this.stamp(now), k: 'masks' });
  }

  laser(pos: { x: number; y: number } | null, now: number) {
    if (this.paused) return;
    if (!pos) {
      if (!this.laserVisible) return;
      this.laserVisible = false;
      this.events.push({ t: this.stamp(now), k: 'laser', x: null, y: null });
      return;
    }
    if (now - this.lastLaserAt < LASER_INTERVAL_MS) return;
    this.lastLaserAt = now;
    this.laserVisible = true;
    this.events.push({ t: this.stamp(now), k: 'laser', x: Math.round(pos.x), y: Math.round(pos.y) });
  }

  get eventCount() {
    return this.events.length;
  }

  finish(now: number): LessonRecordingData {
    const durationMs = Math.round(Math.max(this.clock.elapsed(now), this.lastT));
    return {
      version: 1,
      boardId: this.boardId,
      durationMs,
      initial: this.initial,
      events: [...this.events],
    };
  }
}

// ---------- 重播 ----------

export interface LessonViewState {
  pages: BoardPage[];
  pageIdx: number;
  step: number | null;
  mode: LessonMode;
  revealed: Set<string>;
  laser: { x: number; y: number } | null;
  /** 筆跡物件出現的時間（毫秒），用於逐點畫出 */
  inkStartedAt: Map<string, number>;
}

function initialState(data: LessonRecordingData): LessonViewState {
  return {
    pages: data.initial.pages,
    pageIdx: data.initial.pageIdx,
    step: data.initial.step,
    mode: data.initial.mode,
    revealed: new Set(),
    laser: null,
    inkStartedAt: new Map(),
  };
}

function applyEvent(state: LessonViewState, ev: LessonEvent): LessonViewState {
  switch (ev.k) {
    case 'diff': {
      const inkStartedAt = new Map(state.inkStartedAt);
      for (const pd of ev.d.pages ?? []) for (const o of pd.add ?? []) if (o.kind === 'ink') inkStartedAt.set(o.id, ev.t);
      const pages = applyPagesDiff(state.pages, ev.d);
      return { ...state, pages, pageIdx: Math.min(state.pageIdx, Math.max(0, pages.length - 1)), inkStartedAt };
    }
    case 'page':
      return { ...state, pageIdx: ev.i, revealed: new Set(), laser: null };
    case 'step':
      return { ...state, step: ev.s };
    case 'mode':
      return { ...state, mode: ev.m };
    case 'reveal':
      return { ...state, revealed: new Set([...state.revealed, ev.id]) };
    case 'masks':
      return { ...state, revealed: new Set() };
    case 'laser':
      return { ...state, laser: ev.x === null || ev.y === null ? null : { x: ev.x, y: ev.y } };
  }
}

/** 依時間計算重播畫面；順向播放時沿用上次結果，倒轉時從頭重算 */
export class LessonTimeline {
  private cursor = 0;
  private state: LessonViewState;
  private lastT = -1;

  constructor(readonly data: LessonRecordingData) {
    this.state = initialState(data);
  }

  stateAt(t: number): LessonViewState {
    if (t < this.lastT) {
      this.cursor = 0;
      this.state = initialState(this.data);
    }
    this.lastT = t;
    const events = this.data.events;
    while (this.cursor < events.length && events[this.cursor].t <= t) {
      this.state = applyEvent(this.state, events[this.cursor]);
      this.cursor += 1;
    }
    return this.state;
  }
}

// ---------- 音訊 ----------

/** MP4 優先（有正確長度、Safari 可播），其次 WebM/Ogg Opus */
export const AUDIO_MIME_CANDIDATES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'];

export function pickAudioMimeType(isTypeSupported: (type: string) => boolean): string | undefined {
  return AUDIO_MIME_CANDIDATES.find((type) => {
    try {
      return isTypeSupported(type);
    } catch {
      return false;
    }
  });
}

export interface AudioCapture {
  mimeType: string;
  pause(): void;
  resume(): void;
  stop(): Promise<Blob>;
}

/** 麥克風錄音（語音 64 kbps）；拒絕權限或不支援時回傳 null */
export async function startAudioCapture(): Promise<AudioCapture | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    return null;
  }
  const mimeType = pickAudioMimeType((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) return null;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch {
    return null;
  }
  const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.start(1000);
  return {
    mimeType,
    pause: () => recorder.state === 'recording' && recorder.pause(),
    resume: () => recorder.state === 'paused' && recorder.resume(),
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((tr) => tr.stop());
          resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
        };
        if (recorder.state === 'inactive') recorder.onstop(new Event('stop'));
        else recorder.stop();
      }),
  };
}
