/**
 * 雲端後端的最小介面。同步邏輯只依賴這個介面：
 * 目前實作為 Supabase（supabaseBackend.ts），搬家時只需另寫一份實作（docs/CLOUD_PLAN.md 第 3 節）。
 */

export interface TeacherRow {
  id: string;
  auth_uid: string;
  email: string;
  display_name: string | null;
  school: string | null;
  record_exams: boolean;
  consent_at: string | null;
  consent_ver: string | null;
}

export interface CloudProjectRow {
  id: string;
  teacher_id: string;
  title: string;
  subject: string | null;
  meta: Record<string, unknown>;
  rev: number;
  updated_at: string;
}

export type CloudProjectSummary = Omit<CloudProjectRow, 'meta' | 'teacher_id'> & { local_id: string | null };

export interface ChildRow {
  id: string;
  project_id: string;
  teacher_id: string;
  content: Record<string, unknown>;
  /** 只有 chapter 有 */
  title?: string;
  kind?: 'handout' | 'exam';
}

export type ChildTable = 'chapter' | 'board';

export interface AssetRow {
  id: string;
  teacher_id: string;
  path: string;
  mime: string;
  bytes: number;
  sha256: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
}

export interface CloudBackend {
  currentUser(): Promise<AuthUser | null>;

  getTeacher(): Promise<TeacherRow | null>;
  insertTeacher(row: TeacherRow): Promise<TeacherRow>;
  deleteTeacher(id: string): Promise<void>;

  listProjects(): Promise<CloudProjectSummary[]>;
  getProject(id: string): Promise<CloudProjectRow | null>;
  findProjectByLocalId(localId: string): Promise<CloudProjectRow | null>;
  insertProject(row: Omit<CloudProjectRow, 'rev' | 'updated_at'>): Promise<CloudProjectRow>;
  /** 以 expectedRev 做樂觀鎖；版本不符（別台裝置已更新）回傳 null */
  updateProject(
    row: Omit<CloudProjectRow, 'rev' | 'updated_at'>,
    expectedRev: number | null,
  ): Promise<CloudProjectRow | null>;
  deleteProject(id: string): Promise<void>;

  listChildren(table: ChildTable, projectId: string): Promise<ChildRow[]>;
  upsertChildren(table: ChildTable, rows: ChildRow[]): Promise<void>;
  deleteChildren(table: ChildTable, projectId: string, ids: string[]): Promise<void>;

  findAssets(sha256s: string[]): Promise<AssetRow[]>;
  listAssets(): Promise<AssetRow[]>;
  insertAsset(row: AssetRow): Promise<void>;
  uploadFile(path: string, data: Uint8Array, mime: string): Promise<void>;
  downloadFile(path: string): Promise<Uint8Array>;
  removeFiles(paths: string[]): Promise<void>;
}
