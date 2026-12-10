import { useCallback, useEffect, useState, type RefObject } from 'react';

type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type FsDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
};

export function fullscreenElement(): Element | null {
  const doc = document as FsDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export function fullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FsDocument;
  return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
}

/**
 * 以 Fullscreen API 讓指定元素真正全螢幕（隱藏瀏覽器分頁與工具列）。
 * 不支援時（iPhone Safari 等）回傳 supported=false，呼叫端改用 CSS 滿版。
 */
export function useFullscreen(ref: RefObject<HTMLElement>) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(ref.current) && fullscreenElement() === ref.current);
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, [ref]);

  const enter = useCallback(async (): Promise<boolean> => {
    const el = ref.current as FsElement | null;
    if (!el || !fullscreenSupported()) return false;
    if (fullscreenElement() === el) return true;
    try {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else await el.webkitRequestFullscreen?.();
      return true;
    } catch {
      return false;
    }
  }, [ref]);

  const exit = useCallback(async () => {
    const doc = document as FsDocument;
    if (!fullscreenElement()) return;
    try {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else await doc.webkitExitFullscreen?.();
    } catch {
      // 已離開全螢幕
    }
  }, []);

  return { isFullscreen, supported: fullscreenSupported(), enter, exit };
}
