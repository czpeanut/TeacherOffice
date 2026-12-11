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

/** 記憶體後端：測試同步邏輯用，行為比照資料庫（版本號遞增、只看得到自己的資料） */
export class MemoryBackend implements CloudBackend {
  user: AuthUser | null = null;
  teachers = new Map<string, TeacherRow>();
  projects = new Map<string, CloudProjectRow>();
  children: Record<ChildTable, Map<string, ChildRow>> = { chapter: new Map(), board: new Map() };
  assets = new Map<string, AssetRow>();
  files = new Map<string, Uint8Array>();
  private clock = 0;

  private now() {
    this.clock += 1;
    return new Date(Date.UTC(2026, 0, 1, 0, 0, this.clock)).toISOString();
  }

  private me(): TeacherRow | null {
    return [...this.teachers.values()].find((t) => t.auth_uid === this.user?.id) ?? null;
  }

  private mine<T extends { teacher_id: string }>(rows: Iterable<T>): T[] {
    const me = this.me();
    return me ? [...rows].filter((r) => r.teacher_id === me.id) : [];
  }

  async currentUser() {
    return this.user;
  }

  async getTeacher() {
    return this.me();
  }

  async insertTeacher(row: TeacherRow) {
    if (row.auth_uid !== this.user?.id) throw new Error('RLS');
    this.teachers.set(row.id, row);
    return row;
  }

  async deleteTeacher(id: string) {
    if (this.me()?.id !== id) return;
    for (const p of [...this.projects.values()]) if (p.teacher_id === id) await this.deleteProject(p.id);
    for (const [k, a] of this.assets) if (a.teacher_id === id) this.assets.delete(k);
    this.teachers.delete(id);
  }

  async listProjects(): Promise<CloudProjectSummary[]> {
    return this.mine(this.projects.values()).map(({ meta, teacher_id: _t, ...rest }) => ({
      ...rest,
      local_id: typeof meta.id === 'string' ? meta.id : null,
    }));
  }

  async getProject(id: string) {
    return this.mine(this.projects.values()).find((p) => p.id === id) ?? null;
  }

  async findProjectByLocalId(localId: string) {
    return this.mine(this.projects.values()).find((p) => p.meta.id === localId) ?? null;
  }

  async insertProject(row: Omit<CloudProjectRow, 'rev' | 'updated_at'>) {
    if (row.teacher_id !== this.me()?.id) throw new Error('RLS');
    if (this.projects.has(row.id)) throw new Error('duplicate key');
    const saved = { ...row, rev: 1, updated_at: this.now() };
    this.projects.set(row.id, saved);
    return saved;
  }

  async updateProject(row: Omit<CloudProjectRow, 'rev' | 'updated_at'>, expectedRev: number | null) {
    const cur = await this.getProject(row.id);
    if (!cur || (expectedRev !== null && cur.rev !== expectedRev)) return null;
    const saved = { ...cur, ...row, rev: cur.rev + 1, updated_at: this.now() };
    this.projects.set(row.id, saved);
    return saved;
  }

  async deleteProject(id: string) {
    if (!(await this.getProject(id))) return;
    this.projects.delete(id);
    for (const t of ['chapter', 'board'] as const) {
      for (const [k, c] of this.children[t]) if (c.project_id === id) this.children[t].delete(k);
    }
  }

  async listChildren(table: ChildTable, projectId: string) {
    return this.mine(this.children[table].values()).filter((c) => c.project_id === projectId);
  }

  async upsertChildren(table: ChildTable, rows: ChildRow[]) {
    for (const r of rows) {
      const project = await this.getProject(r.project_id);
      if (!project || r.teacher_id !== this.me()?.id) throw new Error('RLS');
      this.children[table].set(`${r.project_id}:${r.id}`, structuredClone(r));
    }
  }

  async deleteChildren(table: ChildTable, projectId: string, ids: string[]) {
    for (const id of ids) this.children[table].delete(`${projectId}:${id}`);
  }

  async findAssets(sha256s: string[]) {
    return this.mine(this.assets.values()).filter((a) => sha256s.includes(a.sha256));
  }

  async listAssets() {
    return this.mine(this.assets.values());
  }

  async insertAsset(row: AssetRow) {
    this.assets.set(row.path, row);
  }

  private ownsPath(path: string) {
    const me = this.me();
    return Boolean(me && path.startsWith(`${me.id}/`));
  }

  async uploadFile(path: string, data: Uint8Array) {
    if (!this.ownsPath(path)) throw new Error('RLS');
    this.files.set(path, data);
  }

  async downloadFile(path: string) {
    const data = this.ownsPath(path) ? this.files.get(path) : undefined;
    if (!data) throw new Error('not found');
    return data;
  }

  async removeFiles(paths: string[]) {
    for (const p of paths) if (this.ownsPath(p)) this.files.delete(p);
  }
}
