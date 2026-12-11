/** 內容中的 data URL 圖片 ↔ 雲端資產路徑 */

export const ASSET_REF_PREFIX = 'pageout-asset:';
/** 小於此長度的 data URL（例如小圖示）直接留在內容裡 */
export const INLINE_THRESHOLD = 1024;

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
};

export function extensionForMime(mime: string): string {
  return EXT_BY_MIME[mime] ?? 'bin';
}

export interface DecodedDataUrl {
  mime: string;
  bytes: Uint8Array;
}

export function decodeDataUrl(url: string): DecodedDataUrl | null {
  const m = /^data:([^;,]+)((?:;[^;,]+)*),([\s\S]*)$/.exec(url);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const isBase64 = /;base64/i.test(m[2]);
  try {
    if (isBase64) {
      const bin = atob(m[3].replace(/\s+/g, ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return { mime, bytes };
    }
    return { mime, bytes: new TextEncoder().encode(decodeURIComponent(m[3])) };
  } catch {
    return null;
  }
}

export function encodeDataUrl(mime: string, bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function isInlineImage(value: string): boolean {
  return value.length >= INLINE_THRESHOLD && value.startsWith('data:image/');
}

async function mapStrings(value: unknown, fn: (s: string) => Promise<string>): Promise<unknown> {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return Promise.all(value.map((v) => mapStrings(v, fn)));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = await mapStrings(v, fn);
    return out;
  }
  return value;
}

/** 把內容中的大型 data URL 圖片交給 store 上傳，換成 `pageout-asset:<path>` */
export async function extractInlineImages<T>(
  value: T,
  store: (image: DecodedDataUrl & { sha256: string }) => Promise<string>,
): Promise<T> {
  const cache = new Map<string, Promise<string>>();
  return (await mapStrings(value, async (s) => {
    if (!isInlineImage(s)) return s;
    let pending = cache.get(s);
    if (!pending) {
      pending = (async () => {
        const decoded = decodeDataUrl(s);
        if (!decoded) return s;
        const sha256 = await sha256Hex(decoded.bytes);
        return ASSET_REF_PREFIX + (await store({ ...decoded, sha256 }));
      })();
      cache.set(s, pending);
    }
    return pending;
  })) as T;
}

/** 把 `pageout-asset:<path>` 還原成 data URL（本機格式不變，離線可顯示） */
export async function restoreInlineImages<T>(
  value: T,
  load: (path: string) => Promise<DecodedDataUrl>,
): Promise<T> {
  const cache = new Map<string, Promise<string>>();
  return (await mapStrings(value, async (s) => {
    if (!s.startsWith(ASSET_REF_PREFIX)) return s;
    const path = s.slice(ASSET_REF_PREFIX.length);
    let pending = cache.get(path);
    if (!pending) {
      pending = load(path).then(({ mime, bytes }) => encodeDataUrl(mime, bytes));
      cache.set(path, pending);
    }
    return pending;
  })) as T;
}

/** 列出內容引用的雲端資產路徑 */
export function collectAssetRefs(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') {
    if (value.startsWith(ASSET_REF_PREFIX)) out.add(value.slice(ASSET_REF_PREFIX.length));
  } else if (Array.isArray(value)) {
    for (const v of value) collectAssetRefs(v, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectAssetRefs(v, out);
  }
  return out;
}
