import { useState } from 'react';
import type { LessonRecordingMeta } from '@lectern/model';
import { Circle, ListVideo, Pause, Play, Square, Trash2, X } from 'lucide-react';
import { formatDuration } from './recording.js';
import type { useLessonRecording } from './useLessonRecording.js';
import { LESSON_SPEEDS } from './useLessonPlayback.js';

type LessonRecording = ReturnType<typeof useLessonRecording>;

function buttonClasses(big: boolean) {
  return {
    btn: big
      ? 'flex h-12 min-w-12 items-center justify-center gap-1.5 px-2 text-sm cursor-pointer'
      : 'inline-flex h-9 items-center gap-1.5 border px-3 text-sm cursor-pointer',
    idle: big ? 'text-slate-100 hover:bg-slate-700' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
  };
}

/** 「錄板書」：記錄筆跡事件＋麥克風，檔案存在專案內，可在 App 內同步重播 */
export function LessonRecordButton({ rec, variant }: { rec: LessonRecording; variant: 'toolbar' | 'dock' }) {
  const big = variant === 'dock';
  const { btn, idle } = buttonClasses(big);
  if (!rec.available) return null;
  const active = rec.status === 'recording' || rec.status === 'paused';
  return (
    <div className="relative flex items-center gap-1" data-lesson-recording={rec.status}>
      {active ? (
        <>
          <span
            className={`inline-flex items-center gap-1.5 bg-[#12766e] px-2 font-semibold tabular-nums text-white ${big ? 'h-12 text-base' : 'h-9 text-sm'}`}
            data-lesson-status=""
          >
            <Circle className={`h-3 w-3 fill-white ${rec.status === 'paused' ? '' : 'animate-pulse'}`} />
            {rec.status === 'paused' ? '板書暫停' : '錄板書'} {formatDuration(rec.elapsed)}
          </span>
          <button
            type="button"
            onClick={rec.status === 'paused' ? rec.resume : rec.pause}
            className={`${btn} ${idle}`}
            title={rec.status === 'paused' ? '繼續錄板書' : '暫停錄板書'}
          >
            {rec.status === 'paused' ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
          </button>
          <button type="button" onClick={() => void rec.stop()} className={`${btn} ${idle}`} title="停止並存到專案">
            <Square className="h-5 w-5 fill-current" />
            {big ? null : '存檔'}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => void rec.start()}
          disabled={rec.status !== 'idle'}
          className={`${btn} ${idle} disabled:opacity-40`}
          title="錄板書：記錄筆跡與聲音，存在專案內，可在任何裝置重播（檔案很小）"
        >
          <Circle className="h-4 w-4 fill-[#12766e] text-[#12766e]" />
          {rec.status === 'saving' ? '存檔中' : rec.status === 'starting' ? '準備中' : '錄板書'}
        </button>
      )}
      {rec.message ? (
        <div
          className={`absolute z-[60] w-max max-w-80 bg-slate-900 px-3 py-1.5 text-xs text-white shadow-lg ${
            big ? 'bottom-full mb-2 right-0' : 'top-full mt-1 right-0'
          }`}
          role="status"
        >
          {rec.message}
        </div>
      ) : null}
    </div>
  );
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** 本白板的板書錄音清單 */
export function LessonListButton({
  recordings,
  onPlay,
  onDelete,
  busyId,
}: {
  recordings: LessonRecordingMeta[];
  onPlay: (meta: LessonRecordingMeta) => void;
  onDelete?: (meta: LessonRecordingMeta) => void;
  busyId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" data-lesson-list="">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-1.5 border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
        title="播放已錄的板書錄音"
      >
        <ListVideo className="h-4 w-4" /> 板書錄音（{recordings.length}）
      </button>
      {open && (
        <div className="absolute right-0 top-full z-[60] mt-1 w-80 border border-slate-300 bg-white shadow-xl">
          {recordings.length === 0 ? (
            <p className="px-3 py-3 text-xs leading-relaxed text-slate-500">
              還沒有板書錄音。按「錄板書」開始，上課的筆跡、翻頁與聲音都會記錄下來，存在這個專案裡。
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {recordings.map((r) => (
                <li key={r.id} className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-b-0">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onPlay(r);
                    }}
                    disabled={busyId === r.id}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-[#12766e] cursor-pointer disabled:opacity-50"
                    data-lesson-play={r.id}
                  >
                    <Play className="h-4 w-4 shrink-0 text-[#12766e]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.title}</span>
                      <span className="block text-[11px] text-slate-500">
                        {formatDate(r.createdAt)} · {formatDuration(r.durationMs)}
                        {r.audioAsset ? '' : ' · 無聲音'} · {(r.sizeBytes / 1024).toFixed(0)} KB
                      </span>
                    </span>
                  </button>
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`刪除「${r.title}」？`)) onDelete(r);
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label="刪除板書錄音"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export interface LessonPlayerBarProps {
  title: string;
  t: number;
  duration: number;
  playing: boolean;
  speed: number;
  hasAudio: boolean;
  pageLabel: string;
  onToggle: () => void;
  onSeek: (ms: number) => void;
  onSpeed: (speed: number) => void;
  onClose: () => void;
}

/** 重播控制列（觸控友善） */
export function LessonPlayerBar(props: LessonPlayerBarProps) {
  return (
    <div
      className="absolute inset-x-0 bottom-0 z-[55] flex items-center gap-2 bg-slate-900/95 px-3 py-2 text-sm text-white shadow-2xl"
      data-lesson-player=""
    >
      <button
        type="button"
        onClick={props.onToggle}
        className="flex h-12 w-12 shrink-0 items-center justify-center bg-[#12766e] hover:bg-[#0f625b] cursor-pointer"
        aria-label={props.playing ? '暫停' : '播放'}
        data-lesson-toggle=""
      >
        {props.playing ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
      </button>
      <span className="w-28 shrink-0 text-center tabular-nums" data-lesson-time="">
        {formatDuration(props.t)} / {formatDuration(props.duration)}
      </span>
      <input
        type="range"
        min={0}
        max={Math.max(1, Math.round(props.duration))}
        step={100}
        value={Math.round(props.t)}
        onChange={(e) => props.onSeek(Number(e.target.value))}
        className="h-12 min-w-0 flex-1 cursor-pointer accent-[#12766e]"
        aria-label="播放進度"
        data-lesson-seek=""
      />
      <select
        value={props.speed}
        onChange={(e) => props.onSpeed(Number(e.target.value))}
        className="h-10 shrink-0 border border-slate-600 bg-slate-800 px-2 text-white"
        aria-label="播放速度"
      >
        {LESSON_SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
      <span className="hidden max-w-56 shrink truncate text-xs text-slate-300 md:inline">
        {props.title} · {props.pageLabel}
        {props.hasAudio ? '' : ' · 無聲音'}
      </span>
      <button
        type="button"
        onClick={props.onClose}
        className="flex h-12 shrink-0 items-center gap-1 px-3 hover:bg-slate-700 cursor-pointer"
        aria-label="結束重播"
      >
        <X className="h-5 w-5" /> 結束
      </button>
    </div>
  );
}
