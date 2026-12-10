import { describe, expect, it } from 'vitest';
import { createHistory, recordHistory, redoHistory, undoHistory, HISTORY_LIMIT } from './history.js';
import {
  formatDuration,
  getRecordingSupport,
  pickRecordingMimeType,
  RecordingClock,
  recordingFileName,
} from './recording.js';

describe('undo history', () => {
  it('records, coalesces rapid edits, undoes and redoes', () => {
    let h = createHistory<string>();
    h = recordHistory(h, 'a', 0);
    h = recordHistory(h, 'b', 100); // 拖曳中：合併
    expect(h.past).toEqual(['a']);
    h = recordHistory(h, 'b', 1000);
    expect(h.past).toEqual(['a', 'b']);
    const u = undoHistory(h, 'c');
    expect(u?.value).toBe('b');
    const r = redoHistory(u!.history, 'b');
    expect(r?.value).toBe('c');
    expect(undoHistory(createHistory<string>(), 'x')).toBeNull();
    // 新編輯清空重做
    expect(recordHistory(u!.history, 'b', 5000).future).toEqual([]);
  });

  it('keeps at most HISTORY_LIMIT entries', () => {
    let h = createHistory<number>();
    for (let i = 0; i < HISTORY_LIMIT + 10; i += 1) h = recordHistory(h, i, i * 1000);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(10);
  });
});

describe('recording helpers', () => {
  it('prefers mp4 then webm', () => {
    expect(pickRecordingMimeType((t) => t.startsWith('video/webm'))).toBe('video/webm;codecs=vp9,opus');
    expect(pickRecordingMimeType(() => true)).toBe('video/mp4;codecs=avc1.42E01E,mp4a.40.2');
    expect(pickRecordingMimeType(() => false)).toBeUndefined();
  });

  it('reports support and reasons', () => {
    expect(getRecordingSupport({ isSecureContext: false }).supported).toBe(false);
    const mobile = getRecordingSupport({ isSecureContext: true, navigator: { mediaDevices: {} } });
    expect(mobile.supported).toBe(false);
    expect(mobile.reason).toContain('Chrome');
    const desktop = getRecordingSupport({
      isSecureContext: true,
      navigator: { mediaDevices: { getDisplayMedia: () => undefined } },
      MediaRecorder: { isTypeSupported: (t: string) => t === 'video/webm' },
      CropTarget: { fromElement: () => undefined },
    });
    expect(desktop).toEqual({ supported: true, mimeType: 'video/webm', canCropToElement: true });
  });

  it('names files and formats durations', () => {
    expect(recordingFileName(new Date(2026, 11, 10, 9, 5), 'video/mp4;codecs=avc1')).toBe('課堂錄影-20261210-0905.mp4');
    expect(recordingFileName(new Date(2026, 0, 2, 13, 40), 'video/webm')).toBe('課堂錄影-20260102-1340.webm');
    expect(formatDuration(65_400)).toBe('01:05');
  });

  it('excludes paused time from the clock', () => {
    const clock = new RecordingClock(0);
    clock.pause(1000);
    clock.resume(5000);
    expect(clock.elapsed(6500)).toBe(2500);
  });
});
