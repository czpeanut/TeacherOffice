import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AssetRow,
  AuthUser,
  ChildRow,
  ChildTable,
  CloudBackend,
  CloudProjectRow,
  CloudProjectSummary,
  TeacherRow,
} from './backend.js';

export const PAGEOUT_SCHEMA = 'pageout';
export const PAGEOUT_BUCKET = 'pageout-assets';
/** 段考題庫附圖（只能讀自己取過題目的圖） */
export const PAGEOUT_BANK_BUCKET = 'pageout-bank';

/** 伺服器函式錯誤；message 為函式丟出的代碼（例：bank_daily_limit） */
export class CloudRpcError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'CloudRpcError';
  }
}


export interface SupabaseConfig {
  url: string;
  /** 公開金鑰（anon／publishable）；絕不可放 service role */
  publishableKey: string;
}

function check<T>(result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

const PROJECT_COLUMNS = 'id,teacher_id,title,subject,meta,rev,updated_at';

/** Supabase 實作；Supabase 專屬的呼叫只出現在這個檔案 */
export class SupabaseBackend implements CloudBackend {
  readonly client: SupabaseClient;

  constructor(config: SupabaseConfig) {
    this.client = createClient(config.url, config.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    });
  }

  private get db() {
    return this.client.schema(PAGEOUT_SCHEMA);
  }

  // ---------- 登入 ----------

  async signInWithGoogle(redirectTo: string): Promise<void> {
    const { error } = await this.client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw new Error(error.message);
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut();
  }

  onAuthChange(callback: (user: AuthUser | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => callback(toUser(session)));
    return () => data.subscription.unsubscribe();
  }

  async currentUser(): Promise<AuthUser | null> {
    const { data } = await this.client.auth.getSession();
    return toUser(data.session);
  }

  // ---------- 老師 ----------

  async getTeacher(): Promise<TeacherRow | null> {
    return check(await this.db.from('teacher').select('*').is('deleted_at', null).maybeSingle()) as TeacherRow | null;
  }

  async insertTeacher(row: TeacherRow): Promise<TeacherRow> {
    return check(await this.db.from('teacher').insert(row).select('*').single()) as TeacherRow;
  }

  async deleteTeacher(id: string): Promise<void> {
    check(await this.db.from('teacher').delete().eq('id', id));
  }

  // ---------- 專案 ----------

  async listProjects(): Promise<CloudProjectSummary[]> {
    return check(
      await this.db
        .from('project')
        .select('id,title,subject,rev,updated_at,local_id:meta->>id')
        .is('deleted_at', null)
        .order('updated_at', { ascending: false }),
    ) as CloudProjectSummary[];
  }

  async getProject(id: string): Promise<CloudProjectRow | null> {
    return check(await this.db.from('project').select(PROJECT_COLUMNS).eq('id', id).maybeSingle()) as CloudProjectRow | null;
  }

  async findProjectByLocalId(localId: string): Promise<CloudProjectRow | null> {
    const rows = check(
      await this.db.from('project').select(PROJECT_COLUMNS).eq('meta->>id', localId).is('deleted_at', null).limit(1),
    ) as CloudProjectRow[];
    return rows[0] ?? null;
  }

  async insertProject(row: Omit<CloudProjectRow, 'rev' | 'updated_at'>): Promise<CloudProjectRow> {
    return check(await this.db.from('project').insert(row).select(PROJECT_COLUMNS).single()) as CloudProjectRow;
  }

  async updateProject(
    row: Omit<CloudProjectRow, 'rev' | 'updated_at'>,
    expectedRev: number | null,
  ): Promise<CloudProjectRow | null> {
    let query = this.db
      .from('project')
      .update({ title: row.title, subject: row.subject, meta: row.meta })
      .eq('id', row.id);
    if (expectedRev !== null) query = query.eq('rev', expectedRev);
    const rows = check(await query.select(PROJECT_COLUMNS)) as CloudProjectRow[];
    return rows[0] ?? null;
  }

  async deleteProject(id: string): Promise<void> {
    check(await this.db.from('project').delete().eq('id', id));
  }

  // ---------- 章節／白板 ----------

  async listChildren(table: ChildTable, projectId: string): Promise<ChildRow[]> {
    const columns = table === 'chapter' ? 'id,project_id,teacher_id,title,kind,content' : 'id,project_id,teacher_id,content';
    return check(await this.db.from(table).select(columns).eq('project_id', projectId).is('deleted_at', null)) as unknown as ChildRow[];
  }

  async upsertChildren(table: ChildTable, rows: ChildRow[]): Promise<void> {
    check(await this.db.from(table).upsert(rows, { onConflict: 'project_id,id' }));
  }

  async deleteChildren(table: ChildTable, projectId: string, ids: string[]): Promise<void> {
    check(await this.db.from(table).delete().eq('project_id', projectId).in('id', ids));
  }

  // ---------- 資產 ----------

  async findAssets(sha256s: string[]): Promise<AssetRow[]> {
    if (!sha256s.length) return [];
    return check(await this.db.from('asset').select('*').in('sha256', sha256s)) as AssetRow[];
  }

  async listAssets(): Promise<AssetRow[]> {
    return check(await this.db.from('asset').select('*')) as AssetRow[];
  }

  async insertAsset(row: AssetRow): Promise<void> {
    check(await this.db.from('asset').upsert(row, { onConflict: 'path', ignoreDuplicates: true }));
  }

  async uploadFile(path: string, data: Uint8Array, mime: string): Promise<void> {
    const { error } = await this.client.storage
      .from(PAGEOUT_BUCKET)
      .upload(path, new Blob([data as Uint8Array<ArrayBuffer>], { type: mime }), { contentType: mime, upsert: true });
    if (error) throw new Error(error.message);
  }

  async downloadFile(path: string): Promise<Uint8Array> {
    const { data, error } = await this.client.storage.from(PAGEOUT_BUCKET).download(path);
    if (error || !data) throw new Error(error?.message ?? `無法下載 ${path}`);
    return new Uint8Array(await data.arrayBuffer());
  }

  async removeFiles(paths: string[]): Promise<void> {
    if (!paths.length) return;
    const { error } = await this.client.storage.from(PAGEOUT_BUCKET).remove(paths);
    if (error) throw new Error(error.message);
  }

  // ---------- 內測白名單 ----------

  /** 目前登入帳號是否在內測白名單（pageout.beta_status） */
  async betaStatus(): Promise<boolean> {
    return (await this.rpc<boolean>('beta_status', {})) === true;
  }

  // ---------- 段考題庫（pageout.bank_* 函式） ----------

  async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw new CloudRpcError(error.message, error.code);
    return data as T;
  }

  async downloadBankImage(path: string): Promise<Blob> {
    const { data, error } = await this.client.storage.from(PAGEOUT_BANK_BUCKET).download(path);
    if (error || !data) throw new CloudRpcError(error?.message ?? 'download failed');
    return data;
  }

}

function toUser(session: Session | null): AuthUser | null {
  const u = session?.user;
  if (!u) return null;
  const meta = u.user_metadata as { full_name?: string; name?: string } | undefined;
  return { id: u.id, email: u.email ?? '', name: meta?.full_name ?? meta?.name };
}
