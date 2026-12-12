import type { SupabaseBackend } from '@lectern/cloud';
import { OleqsBankError, type OleqsBankResult, type OleqsBankSource, type OleqsBankUnitMeta } from '@lectern/packs';

/** 段考題庫可用狀態：需登入且已同意雲端條款 */
/** beta：已登入但不在內測白名單（開發中，暫未開放） */
export type BankAccessState = 'ready' | 'signedOut' | 'consent' | 'loading' | 'beta';

export interface BankAccess {
  source: OleqsBankSource;
  state: BankAccessState;
  /** 開啟雲端帳號面板（登入／同意條款） */
  onLogin: () => void;
}

function toBankError(err: unknown): OleqsBankError {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('bank_login_required'))
    return new OleqsBankError('login', '請先登入並同意雲端條款，才能使用歷屆段考題。');
  if (msg.includes('beta_not_allowed')) return new OleqsBankError('login', '開發中，暫未開放。');
  if (msg.includes('bank_daily_limit')) return new OleqsBankError('limit', '今日取題數已達上限，請明天再試。');
  return new OleqsBankError('network', `段考題庫連線失敗：${msg}`);
}

/** 經 Supabase 函式取題；目錄依年級快取，附圖依鍵快取 */
export function createBankSource(getBackend: () => Promise<SupabaseBackend>): OleqsBankSource {
  const indexCache = new Map<number, Promise<OleqsBankUnitMeta[]>>();
  const imageCache = new Map<string, Promise<Blob>>();

  const call = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    try {
      return await (await getBackend()).rpc<T>(fn, args);
    } catch (err) {
      throw toBankError(err);
    }
  };

  return {
    index(grade) {
      let p = indexCache.get(grade);
      if (!p) {
        p = call<OleqsBankUnitMeta[]>('bank_index', { p_grade: grade }).catch((err: unknown) => {
          indexCache.delete(grade);
          throw err;
        });
        indexCache.set(grade, p);
      }
      return p;
    },
    pick(req) {
      return call<OleqsBankResult>('bank_pick', {
        p_units: req.unitIds,
        p_levels: req.levels,
        p_counts: req.typeCounts,
        p_excluded: req.excluded ?? [],
      });
    },
    browse(req) {
      return call<OleqsBankResult & { total: number }>('bank_browse', {
        p_units: req.unitIds,
        p_level: req.level ?? null,
        p_query: req.query ?? null,
        p_offset: req.offset,
        p_limit: req.limit ?? 40,
      });
    },
    image(key) {
      let p = imageCache.get(key);
      if (!p) {
        p = getBackend()
          .then((b) => b.downloadBankImage(`img/${key}.webp`))
          .catch((err: unknown) => {
            imageCache.delete(key);
            throw toBankError(err);
          });
        imageCache.set(key, p);
      }
      return p;
    },
  };
}

const BANK_PUB_KEY = 'pageout.bankPub.';

/** 老師最近選用的段考題庫版本（依分科記憶，抽屜與精靈共用） */
export function readBankPub(subj: string): string | null {
  try {
    return localStorage.getItem(BANK_PUB_KEY + subj);
  } catch {
    return null;
  }
}

export function rememberBankPub(subj: string, pub: string): void {
  try {
    localStorage.setItem(BANK_PUB_KEY + subj, pub);
  } catch {
    /* 無痕模式等：忽略 */
  }
}
