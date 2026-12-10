import { useEffect, useMemo, useRef, useState } from 'react';
import type { LessonRecordingData, LessonRecordingMeta } from '@lectern/model';
import { LessonTimeline, type LessonViewState } from './lessonRecording.js';

export interface LoadedLesson {
  meta: LessonRecordingMeta;
  data: LessonRecordingData;
  audio: Blob | null;
}

export const LESSON_SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/**
 * 板書錄音重播：有錄音時以音訊時間為主時鐘（聲音與筆跡同步），
 * 沒有錄音或音訊已播完時改用畫面時鐘。
 */
export function useLessonPlayback(lesson: LoadedLesson | null) {
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tRef = useRef(0);
  tRef.current = t;

  const timeline = useMemo(() => (lesson ? new LessonTimeline(lesson.data) : null), [lesson]);
  const duration = lesson?.data.durationMs ?? 0;

  // 建立音訊元素
  useEffect(() => {
    setT(0);
    setPlaying(false);
    if (!lesson?.audio) {
      audioRef.current = null;
      return;
    }
    const url = URL.createObjectURL(lesson.audio);
    const audio = new Audio(url);
    audio.preload = 'auto';
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [lesson]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed, lesson]);

  const audioCovers = (ms: number) => {
    const audio = audioRef.current;
    if (!audio) return false;
    const d = audio.duration;
    return !Number.isFinite(d) || ms / 1000 < d - 0.05;
  };

  // 時鐘
  useEffect(() => {
    if (!playing || !lesson) return;
    const audio = audioRef.current;
    if (audio && audioCovers(tRef.current)) {
      audio.currentTime = tRef.current / 1000;
      void audio.play().catch(() => undefined);
    }
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = (now - last) * speed;
      last = now;
      const a = audioRef.current;
      let next: number;
      if (a && !a.paused && !a.ended) next = Math.max(tRef.current, a.currentTime * 1000);
      else next = tRef.current + dt;
      if (next >= duration) {
        tRef.current = duration;
        setT(duration);
        setPlaying(false);
        return;
      }
      tRef.current = next;
      setT(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      audio?.pause();
    };
  }, [playing, lesson, speed, duration]);

  const seek = (ms: number) => {
    const next = Math.max(0, Math.min(duration, ms));
    tRef.current = next;
    setT(next);
    const audio = audioRef.current;
    if (audio) {
      if (audioCovers(next)) {
        audio.currentTime = next / 1000;
        if (playing && audio.paused) void audio.play().catch(() => undefined);
      } else {
        audio.pause();
      }
    }
  };

  const toggle = () => {
    if (!lesson) return;
    if (!playing && tRef.current >= duration) seek(0);
    setPlaying((p) => !p);
  };

  const state: LessonViewState | null = timeline ? timeline.stateAt(t) : null;

  return { t, duration, playing, speed, setSpeed, toggle, seek, state, hasAudio: Boolean(lesson?.audio) };
}
