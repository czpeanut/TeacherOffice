import { useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Mic, MicOff, Pause, Play, Square } from 'lucide-react';
import {
  downloadRecording,
  formatDuration,
  getRecordingSupport,
  startScreenRecording,
  type RecordingResult,
  type RecordingSession,
} from './recording.js';

export interface RecordingControlProps {
  /** 只錄這個區域（白板畫布）；不支援裁切時錄整個分頁 */
  getCropTarget: () => Element | null;
  /** dock：電子白板大按鈕；toolbar：一般工具列 */
  variant: 'toolbar' | 'dock';
  /** 開啟瀏覽器分享對話框前後通知（對話框可能讓瀏覽器離開全螢幕） */
  onPickerOpen?: () => void;
  onPickerClose?: (started: boolean) => void;
}

export function RecordingControl({ getCropTarget, variant, onPickerOpen, onPickerClose }: RecordingControlProps) {
  const support = useMemo(() => getRecordingSupport(), []);
  const [session, setSession] = useState<RecordingSession | null>(null);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [microphone, setMicrophone] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sessionRef = useRef<RecordingSession | null>(null);

  useEffect(() => {
    if (!session) return;
    const id = window.setInterval(() => setElapsed(session.elapsedMs()), 250);
    return () => window.clearInterval(id);
  }, [session]);

  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => setMessage(null), 8000);
    return () => window.clearTimeout(id);
  }, [message]);

  // 離開白板時若仍在錄影，自動結束並存檔
  useEffect(
    () => () => {
      const s = sessionRef.current;
      if (s) void s.stop().then(downloadRecording);
    },
    [],
  );

  const finish = (result: RecordingResult) => {
    sessionRef.current = null;
    setSession(null);
    setPaused(false);
    setElapsed(0);
    downloadRecording(result);
    const mb = (result.blob.size / 1024 / 1024).toFixed(1);
    setMessage(`已下載 ${result.fileName}（${formatDuration(result.durationMs)}，${mb} MB）`);
  };

  const start = async () => {
    if (!support.supported || busy) return;
    setBusy(true);
    onPickerOpen?.();
    let started = false;
    try {
      const s = await startScreenRecording({
        microphone,
        cropTo: getCropTarget(),
        onAutoStop: finish,
      });
      started = true;
      sessionRef.current = s;
      setSession(s);
      setElapsed(0);
      setMessage(
        `${s.cropped ? '只錄白板區域' : '錄製整個分頁'}${s.hasMicrophone ? '＋麥克風' : '（無麥克風）'}`,
      );
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      setMessage(name === 'NotAllowedError' ? '已取消錄影' : `無法開始錄影：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
      onPickerClose?.(started);
    }
  };

  const stop = async () => {
    const s = sessionRef.current;
    if (!s) return;
    finish(await s.stop());
  };

  const togglePause = () => {
    const s = sessionRef.current;
    if (!s) return;
    if (s.isPaused()) s.resume();
    else s.pause();
    setPaused(s.isPaused());
  };

  const big = variant === 'dock';
  const btn = big
    ? 'flex h-12 min-w-12 items-center justify-center gap-1.5 px-2 text-sm'
    : 'inline-flex h-9 items-center gap-1.5 border px-3 text-sm';
  const idleColor = big
    ? 'text-slate-100 hover:bg-slate-700'
    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50';

  return (
    <div className="relative flex items-center gap-1" data-board-recording="">
      {session ? (
        <>
          <span
            className={`inline-flex items-center gap-1.5 bg-red-600 px-2 font-semibold tabular-nums text-white ${big ? 'h-12 text-base' : 'h-9 text-sm'}`}
            data-recording-status=""
          >
            <Circle className={`h-3 w-3 fill-white ${paused ? '' : 'animate-pulse'}`} />
            {paused ? '暫停' : '錄影中'} {formatDuration(elapsed)}
          </span>
          <button type="button" onClick={togglePause} className={`${btn} ${idleColor}`} title={paused ? '繼續錄影' : '暫停錄影'}>
            {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
          </button>
          <button type="button" onClick={() => void stop()} className={`${btn} ${idleColor}`} title="停止並下載">
            <Square className="h-5 w-5 fill-current" />
            {big ? null : '停止'}
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setMicrophone((v) => !v)}
            disabled={!support.supported}
            className={`${btn} ${idleColor} disabled:opacity-40`}
            title={microphone ? '錄製麥克風（點擊關閉）' : '不錄麥克風（點擊開啟）'}
            aria-pressed={microphone}
          >
            {microphone ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => void start()}
            disabled={!support.supported || busy}
            className={`${btn} ${idleColor} disabled:cursor-not-allowed disabled:opacity-40`}
            title={support.supported ? '開始錄影（選擇「此分頁」）' : support.reason}
          >
            <Circle className="h-4 w-4 fill-red-600 text-red-600" />
            錄影
          </button>
        </>
      )}
      {message ? (
        <div
          className={`absolute z-[60] w-max max-w-80 bg-slate-900 px-3 py-1.5 text-xs text-white shadow-lg ${
            big ? 'bottom-full mb-2 right-0' : 'top-full mt-1 right-0'
          }`}
          role="status"
        >
          {message}
        </div>
      ) : null}
    </div>
  );
}
