/**
 * 課堂錄影（瀏覽器原生）：getDisplayMedia 擷取本分頁畫面＋（可選）麥克風，MediaRecorder 編碼。
 * 支援時以 Region Capture（CropTarget）只錄白板區域。可行性與各平台差異見 docs/RECORDING.md。
 */

export interface RecordingSupport {
  supported: boolean;
  /** 不支援的原因（給老師看的說明） */
  reason?: string;
  mimeType?: string;
  /** 是否可只裁切白板區域（Chrome／Edge 104+） */
  canCropToElement: boolean;
}

/** 依優先序挑選錄影格式：MP4（H.264/AAC，Chrome 126+／Safari）優先，否則 WebM */
export const RECORDING_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickRecordingMimeType(isTypeSupported: (type: string) => boolean): string | undefined {
  return RECORDING_MIME_CANDIDATES.find((type) => {
    try {
      return isTypeSupported(type);
    } catch {
      return false;
    }
  });
}

interface RecordingEnv {
  navigator?: { mediaDevices?: { getDisplayMedia?: unknown } };
  MediaRecorder?: { isTypeSupported?: (type: string) => boolean };
  CropTarget?: { fromElement?: unknown };
  isSecureContext?: boolean;
}

export function getRecordingSupport(env: RecordingEnv = globalThis as unknown as RecordingEnv): RecordingSupport {
  const canCropToElement = typeof env.CropTarget?.fromElement === 'function';
  if (env.isSecureContext === false) {
    return { supported: false, reason: '錄影需在 HTTPS 或本機環境下使用', canCropToElement };
  }
  if (typeof env.navigator?.mediaDevices?.getDisplayMedia !== 'function') {
    return {
      supported: false,
      reason: '此裝置的瀏覽器不支援畫面擷取（手機與平板多不支援），請改用電腦版 Chrome／Edge',
      canCropToElement,
    };
  }
  const isTypeSupported = env.MediaRecorder?.isTypeSupported;
  if (typeof isTypeSupported !== 'function') {
    return { supported: false, reason: '此瀏覽器不支援 MediaRecorder 錄影', canCropToElement };
  }
  const mimeType = pickRecordingMimeType((t) => isTypeSupported.call(env.MediaRecorder, t));
  if (!mimeType) return { supported: false, reason: '找不到可用的影片編碼格式', canCropToElement };
  return { supported: true, mimeType, canCropToElement };
}

export function extensionForMime(mimeType: string): 'mp4' | 'webm' {
  return mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
}

export function recordingFileName(date: Date, mimeType: string): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(
    date.getMinutes(),
  )}`;
  return `課堂錄影-${stamp}.${extensionForMime(mimeType)}`;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** 暫停時間不計入的錄影計時器 */
export class RecordingClock {
  private accumulated = 0;
  private runningSince: number | null;

  constructor(now: number) {
    this.runningSince = now;
  }

  pause(now: number) {
    if (this.runningSince === null) return;
    this.accumulated += now - this.runningSince;
    this.runningSince = null;
  }

  resume(now: number) {
    if (this.runningSince === null) this.runningSince = now;
  }

  elapsed(now: number): number {
    return this.accumulated + (this.runningSince === null ? 0 : now - this.runningSince);
  }
}

export interface RecordingResult {
  blob: Blob;
  mimeType: string;
  fileName: string;
  durationMs: number;
}

export interface RecordingSession {
  readonly mimeType: string;
  readonly cropped: boolean;
  readonly hasMicrophone: boolean;
  pause(): void;
  resume(): void;
  isPaused(): boolean;
  elapsedMs(): number;
  /** 停止並取得影片；使用者從瀏覽器「停止分享」時也會自動結束 */
  stop(): Promise<RecordingResult>;
}

export interface StartRecordingOptions {
  /** 一併錄製麥克風（老師講解聲音） */
  microphone: boolean;
  /** 只錄這個元素的範圍（需 Region Capture 支援；否則錄整個分頁） */
  cropTo?: Element | null;
  /** 使用者從瀏覽器列按「停止分享」等原因自動結束時通知 */
  onAutoStop?: (result: RecordingResult) => void;
  videoBitsPerSecond?: number;
}

type DisplayMediaOptions = DisplayMediaStreamOptions & {
  preferCurrentTab?: boolean;
  selfBrowserSurface?: 'include' | 'exclude';
  surfaceSwitching?: 'include' | 'exclude';
  systemAudio?: 'include' | 'exclude';
};

type CroppableTrack = MediaStreamTrack & { cropTo?: (target: unknown) => Promise<void> };

export async function startScreenRecording(options: StartRecordingOptions): Promise<RecordingSession> {
  const support = getRecordingSupport();
  if (!support.supported || !support.mimeType) throw new Error(support.reason ?? '不支援錄影');
  const mimeType = support.mimeType;

  const displayOptions: DisplayMediaOptions = {
    video: { frameRate: 30 },
    audio: true,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    systemAudio: 'exclude',
  };
  const display = await navigator.mediaDevices.getDisplayMedia(displayOptions);
  const videoTrack = display.getVideoTracks()[0] as CroppableTrack | undefined;
  if (!videoTrack) {
    display.getTracks().forEach((t) => t.stop());
    throw new Error('沒有取得畫面');
  }

  // 只錄白板：Region Capture 僅在擷取「本分頁」時有效，失敗則保留整個分頁
  let cropped = false;
  const cropApi = (globalThis as unknown as { CropTarget?: { fromElement(el: Element): Promise<unknown> } })
    .CropTarget;
  if (options.cropTo && cropApi && typeof videoTrack.cropTo === 'function') {
    try {
      await videoTrack.cropTo(await cropApi.fromElement(options.cropTo));
      cropped = true;
    } catch {
      cropped = false;
    }
  }

  let mic: MediaStream | null = null;
  if (options.microphone) {
    try {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      mic = null; // 老師拒絕麥克風權限時仍可錄無聲影片
    }
  }

  const tracks: MediaStreamTrack[] = [videoTrack];
  const displayAudio = display.getAudioTracks();
  let audioContext: AudioContext | null = null;
  if (displayAudio.length && mic) {
    // 分頁聲音與麥克風混成一軌
    audioContext = new AudioContext();
    const dest = audioContext.createMediaStreamDestination();
    audioContext.createMediaStreamSource(new MediaStream(displayAudio)).connect(dest);
    audioContext.createMediaStreamSource(mic).connect(dest);
    tracks.push(...dest.stream.getAudioTracks());
  } else if (mic) {
    tracks.push(...mic.getAudioTracks());
  } else {
    tracks.push(...displayAudio);
  }

  const recorder = new MediaRecorder(new MediaStream(tracks), {
    mimeType,
    videoBitsPerSecond: options.videoBitsPerSecond ?? 2_500_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const clock = new RecordingClock(performance.now());
  const startedAt = new Date();

  let finished: Promise<RecordingResult> | null = null;
  let autoStopped = true;
  const finish = () => {
    if (!finished) {
      finished = new Promise<RecordingResult>((resolve) => {
        recorder.onstop = () => {
          display.getTracks().forEach((t) => t.stop());
          mic?.getTracks().forEach((t) => t.stop());
          void audioContext?.close();
          const result: RecordingResult = {
            blob: new Blob(chunks, { type: mimeType.split(';')[0] }),
            mimeType,
            fileName: recordingFileName(startedAt, mimeType),
            durationMs: clock.elapsed(performance.now()),
          };
          resolve(result);
          if (autoStopped) options.onAutoStop?.(result);
        };
        clock.pause(performance.now());
        if (recorder.state !== 'inactive') recorder.stop();
      });
    }
    return finished;
  };
  // 老師從瀏覽器提示列按「停止分享」
  videoTrack.addEventListener('ended', () => void finish());

  recorder.start(1000);

  return {
    mimeType,
    cropped,
    hasMicrophone: Boolean(mic),
    pause() {
      if (recorder.state === 'recording') {
        recorder.pause();
        clock.pause(performance.now());
      }
    },
    resume() {
      if (recorder.state === 'paused') {
        recorder.resume();
        clock.resume(performance.now());
      }
    },
    isPaused: () => recorder.state === 'paused',
    elapsedMs: () => clock.elapsed(performance.now()),
    stop() {
      autoStopped = false;
      return finish();
    },
  };
}

export function downloadRecording(result: RecordingResult) {
  const url = URL.createObjectURL(result.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
