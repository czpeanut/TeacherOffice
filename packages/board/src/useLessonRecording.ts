import { useEffect, useRef, useState } from 'react';
import type { BoardPage, LessonMode, LessonRecordingData } from '@lectern/model';
import { LessonRecorder, startAudioCapture, type AudioCapture } from './lessonRecording.js';
import { formatDuration } from './recording.js';

export interface SavedLessonRecording {
  data: LessonRecordingData;
  audio: Blob | null;
  audioMime?: string;
  title: string;
}

export interface LessonRecordingInputs {
  boardId: string;
  pages: BoardPage[];
  pageIdx: number;
  step: number | null;
  mode: LessonMode;
  revealedIds: Record<string, boolean>;
  laser: { x: number; y: number } | null;
  onSave?: (rec: SavedLessonRecording) => Promise<void>;
}

export type LessonRecordingStatus = 'idle' | 'starting' | 'recording' | 'paused' | 'saving';

function defaultTitle(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `板書錄音 ${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
}

/** 板書錄音：監看白板狀態變化寫入事件，並同步錄製麥克風 */
export function useLessonRecording(inputs: LessonRecordingInputs) {
  const [status, setStatus] = useState<LessonRecordingStatus>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const recorderRef = useRef<LessonRecorder | null>(null);
  const audioRef = useRef<AudioCapture | null>(null);
  const startedAtRef = useRef(new Date());
  const latest = useRef(inputs);
  latest.current = inputs;

  const prevPages = useRef(inputs.pages);
  const prevPageIdx = useRef(inputs.pageIdx);
  const prevStep = useRef(inputs.step);
  const prevMode = useRef(inputs.mode);
  const prevRevealed = useRef(inputs.revealedIds);

  // 白板內容
  useEffect(() => {
    const rec = recorderRef.current;
    if (rec && prevPages.current !== inputs.pages) rec.pages(prevPages.current, inputs.pages, performance.now());
    prevPages.current = inputs.pages;
  }, [inputs.pages]);

  useEffect(() => {
    const rec = recorderRef.current;
    if (rec && prevPageIdx.current !== inputs.pageIdx) rec.page(inputs.pageIdx, performance.now());
    prevPageIdx.current = inputs.pageIdx;
  }, [inputs.pageIdx]);

  useEffect(() => {
    const rec = recorderRef.current;
    if (rec && prevMode.current !== inputs.mode) rec.mode(inputs.mode, performance.now());
    prevMode.current = inputs.mode;
  }, [inputs.mode]);

  useEffect(() => {
    const rec = recorderRef.current;
    if (rec && prevStep.current !== inputs.step) rec.step(inputs.step, performance.now());
    prevStep.current = inputs.step;
  }, [inputs.step]);

  useEffect(() => {
    const rec = recorderRef.current;
    const before = prevRevealed.current;
    const after = inputs.revealedIds;
    if (rec && before !== after) {
      const now = performance.now();
      const added = Object.keys(after).filter((id) => after[id] && !before[id]);
      if (added.length === 0 && Object.keys(before).length > 0 && Object.keys(after).length === 0) rec.resetMasks(now);
      for (const id of added) rec.reveal(id, now);
    }
    prevRevealed.current = after;
  }, [inputs.revealedIds]);

  useEffect(() => {
    recorderRef.current?.laser(inputs.laser, performance.now());
  }, [inputs.laser]);

  useEffect(() => {
    if (status !== 'recording' && status !== 'paused') return;
    const id = window.setInterval(() => setElapsed(recorderRef.current?.elapsed(performance.now()) ?? 0), 250);
    return () => window.clearInterval(id);
  }, [status]);

  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => setMessage(null), 8000);
    return () => window.clearTimeout(id);
  }, [message]);

  const start = async () => {
    if (status !== 'idle') return;
    setStatus('starting');
    const audio = await startAudioCapture();
    const cur = latest.current;
    audioRef.current = audio;
    startedAtRef.current = new Date();
    recorderRef.current = new LessonRecorder(
      cur.boardId,
      { pages: cur.pages, pageIdx: cur.pageIdx, step: cur.step, mode: cur.mode },
      performance.now(),
    );
    prevPages.current = cur.pages;
    prevPageIdx.current = cur.pageIdx;
    prevStep.current = cur.step;
    prevMode.current = cur.mode;
    prevRevealed.current = cur.revealedIds;
    setElapsed(0);
    setStatus('recording');
    setMessage(audio ? '板書錄音中（含麥克風）' : '板書錄音中（未取得麥克風，僅錄板書）');
  };

  const pause = () => {
    const rec = recorderRef.current;
    if (!rec || rec.isPaused()) return;
    rec.pause(performance.now());
    audioRef.current?.pause();
    setStatus('paused');
  };

  const resume = () => {
    const rec = recorderRef.current;
    if (!rec || !rec.isPaused()) return;
    rec.resume(performance.now());
    audioRef.current?.resume();
    setStatus('recording');
  };

  const stop = async () => {
    const rec = recorderRef.current;
    if (!rec) return;
    recorderRef.current = null;
    setStatus('saving');
    const data = rec.finish(performance.now());
    const audio = audioRef.current;
    audioRef.current = null;
    const blob = audio ? await audio.stop() : null;
    try {
      await latest.current.onSave?.({
        data,
        audio: blob,
        audioMime: audio?.mimeType,
        title: defaultTitle(startedAtRef.current),
      });
      setMessage(`已儲存板書錄音（${formatDuration(data.durationMs)}，${data.events.length} 個事件）`);
    } catch (err) {
      setMessage(`儲存失敗：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setStatus('idle');
      setElapsed(0);
    }
  };

  // 離開白板時自動存檔
  useEffect(
    () => () => {
      if (recorderRef.current) void stop();
    },
    [],
  );

  return { status, elapsed, message, start, pause, resume, stop, available: Boolean(inputs.onSave) };
}
