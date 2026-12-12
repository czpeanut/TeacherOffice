import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthUser, PageoutSync, SupabaseBackend, TeacherRow } from '@lectern/cloud';

/** 課頁雲端（與 OLE-QS 共用的 Supabase 專案）。公開金鑰本來就會出現在前端，可以放在程式裡。 */
export const CLOUD_CONFIG = {
  url: 'https://mpzegiilyxlluctqqunm.supabase.co',
  publishableKey: 'sb_publishable_UuPonhchoTReXWPalBEXkA_VNUF54NE',
};

const SESSION_KEY_PREFIX = 'sb-mpzegiilyxlluctqqunm-auth-token';

export type CloudStatus = 'idle' | 'loading' | 'signedOut' | 'signedIn' | 'error';
/** 內測白名單：unknown 尚未確認、allowed 已開放、denied 開發中暫未開放 */
export type BetaStatus = 'unknown' | 'allowed' | 'denied';

interface CloudHandles {
  backend: SupabaseBackend;
  sync: PageoutSync;
}

function hasStoredSession(): boolean {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith(SESSION_KEY_PREFIX));
  } catch {
    return false;
  }
}

function returnedFromOAuth(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.has('code') || params.has('error_description');
}

/** 雲端程式只在需要時才載入（未登入的老師不會多下載 Supabase 套件） */
export function useCloud() {
  const [status, setStatus] = useState<CloudStatus>('idle');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [teacher, setTeacher] = useState<TeacherRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [beta, setBeta] = useState<BetaStatus>('unknown');
  const handles = useRef<CloudHandles | null>(null);
  const loading = useRef<Promise<CloudHandles> | null>(null);

  const refreshTeacher = useCallback(async () => {
    const h = handles.current;
    if (!h) return null;
    const t = await h.sync.teacher();
    setTeacher(t);
    return t;
  }, []);

  /** 登入後先確認白名單；名單外帳號不讀取老師資料 */
  const checkAccess = useCallback(async (h: CloudHandles) => {
    // 白名單由伺服器強制；查詢失敗（離線、尚未套用 003_beta）時不在前端擋，交給伺服器權限判斷
    const allowed = await h.backend.betaStatus().catch(() => true);
    setBeta(allowed ? 'allowed' : 'denied');
    setTeacher(allowed ? await h.sync.teacher() : null);
  }, []);

  const load = useCallback(async (): Promise<CloudHandles> => {
    if (handles.current) return handles.current;
    if (!loading.current) {
      loading.current = (async () => {
        setStatus('loading');
        const mod = await import('@lectern/cloud');
        const backend = new mod.SupabaseBackend(CLOUD_CONFIG);
        const sync = new mod.PageoutSync(backend, mod.localStorageRevStore());
        handles.current = { backend, sync };
        backend.onAuthChange((u) => {
          setUser(u);
          setStatus(u ? 'signedIn' : 'signedOut');
          if (!u) {
            setTeacher(null);
            setBeta('unknown');
          }
        });
        const params = new URLSearchParams(window.location.search);
        const oauthError = params.get('error_description');
        const u = await backend.currentUser();
        if (params.has('code') || oauthError) {
          // 登入回來後清掉網址上的 code，避免重新整理時重複交換
          params.delete('code');
          params.delete('error');
          params.delete('error_description');
          const qs = params.toString();
          window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
        }
        if (oauthError) setError(`Google 登入失敗：${oauthError}`);
        if (u) await checkAccess(handles.current);
        setUser(u);
        setStatus(u ? 'signedIn' : 'signedOut');
        return handles.current;
      })().catch((err: unknown) => {
        loading.current = null;
        setStatus('error');
        setError(err instanceof Error ? err.message : String(err));
        throw err;
      });
    }
    return loading.current;
  }, [checkAccess]);

  useEffect(() => {
    if (returnedFromOAuth() || hasStoredSession()) void load().catch(() => undefined);
  }, [load]);

  const signIn = useCallback(async () => {
    const h = await load();
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    await h.backend.signInWithGoogle(redirectTo);
  }, [load]);

  const signOut = useCallback(async () => {
    const h = await load();
    await h.backend.signOut();
    setTeacher(null);
    setBeta('unknown');
  }, [load]);

  return { status, user, teacher, beta, error, setError, load, signIn, signOut, refreshTeacher, handles };
}

export type CloudApi = ReturnType<typeof useCloud>;
