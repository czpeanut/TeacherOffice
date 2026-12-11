import JSZip from 'jszip';
import { extensionForMime, extractInlineImages, restoreInlineImages } from './assets.js';
import type { ChildRow, ChildTable, CloudBackend, CloudProjectRow, TeacherRow } from './backend.js';

/** 使用條款／隱私權政策版本；條款改版時遞增，老師需重新同意 */
export const CONSENT_VERSION = '2026-12-v1';

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
};

/** 記錄本機上次同步時看到的雲端版本號，用來偵測其他裝置是否已更新 */
export interface RevStore {
  get(cloudId: string): number | null;
  set(cloudId: string, rev: number): void;
  delete(cloudId: string): void;
}

export function localStorageRevStore(prefix = 'pageout.cloudRev.'): RevStore {
  return {
    get: (id) => {
      const raw = globalThis.localStorage?.getItem(prefix + id);
      return raw === null || raw === undefined ? null : Number(raw);
    },
    set: (id, rev) => globalThis.localStorage?.setItem(prefix + id, String(rev)),
    delete: (id) => globalThis.localStorage?.removeItem(prefix + id),
  };
}

export function memoryRevStore(): RevStore {
  const map = new Map<string, number>();
  return { get: (id) => map.get(id) ?? null, set: (id, rev) => void map.set(id, rev), delete: (id) => void map.delete(id) };
}

export type UploadResult =
  | { status: 'uploaded'; cloudId: string; rev: number; created: boolean; images: number }
  | { status: 'conflict'; cloudId: string; cloudRev: number; cloudUpdatedAt: string };

export interface DownloadResult {
  zip: Uint8Array;
  localId: string;
  title: string;
  rev: number;
}

export class NotRegisteredError extends Error {
  constructor() {
    super('尚未完成雲端帳號設定');
  }
}

function isExam(content: Record<string, unknown>): boolean {
  const blocks = content.content;
  return Array.isArray(blocks) && blocks.some((b) => (b as { type?: string })?.type === 'examHeader');
}

async function readJsonFiles(zip: JSZip, dir: string): Promise<Record<string, unknown>[]> {
  const files = Object.values(zip.files).filter((f) => !f.dir && f.name.startsWith(`${dir}/`) && f.name.endsWith('.json'));
  return Promise.all(files.map(async (f) => JSON.parse(await f.async('string')) as Record<string, unknown>));
}

export class PageoutSync {
  constructor(
    private readonly backend: CloudBackend,
    private readonly revs: RevStore,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  currentUser() {
    return this.backend.currentUser();
  }

  teacher(): Promise<TeacherRow | null> {
    return this.backend.getTeacher();
  }

  /** 第一次登入：建立老師資料並記錄同意的條款版本 */
  async register(input: { displayName?: string; school?: string; recordExams?: boolean }): Promise<TeacherRow> {
    const user = await this.backend.currentUser();
    if (!user) throw new Error('尚未登入');
    const existing = await this.backend.getTeacher();
    if (existing) return existing;
    return this.backend.insertTeacher({
      id: this.newId(),
      auth_uid: user.id,
      email: user.email,
      display_name: input.displayName?.trim() || user.name || null,
      school: input.school?.trim() || null,
      record_exams: input.recordExams ?? true,
      consent_at: new Date().toISOString(),
      consent_ver: CONSENT_VERSION,
    });
  }

  listProjects() {
    return this.backend.listProjects();
  }

  /** 上傳本機專案（.lectern 格式）；雲端已被其他裝置更新時回傳 conflict，force 時直接覆蓋 */
  async uploadProject(zipData: Uint8Array, options: { force?: boolean } = {}): Promise<UploadResult> {
    const teacher = await this.backend.getTeacher();
    if (!teacher) throw new NotRegisteredError();
    const zip = await JSZip.loadAsync(zipData);
    const projectFile = zip.file('project.json');
    if (!projectFile) throw new Error('專案檔缺少 project.json');
    const meta = JSON.parse(await projectFile.async('string')) as Record<string, unknown>;
    const localId = String(meta.id ?? '');
    if (!localId) throw new Error('專案缺少 id');

    const existing = await this.backend.findProjectByLocalId(localId);
    if (existing && !options.force && this.revs.get(existing.id) !== existing.rev) {
      return { status: 'conflict', cloudId: existing.id, cloudRev: existing.rev, cloudUpdatedAt: existing.updated_at };
    }

    // 圖片：同一張只存一次（依 sha256）
    let images = 0;
    const known = new Map<string, string>();
    const store = async (img: { mime: string; bytes: Uint8Array; sha256: string }) => {
      const hit = known.get(img.sha256);
      if (hit) return hit;
      const [found] = await this.backend.findAssets([img.sha256]);
      let path = found?.path;
      if (!path) {
        path = `${teacher.id}/${img.sha256.slice(0, 40)}.${extensionForMime(img.mime)}`;
        await this.backend.uploadFile(path, img.bytes, img.mime);
        await this.backend.insertAsset({
          id: this.newId(),
          teacher_id: teacher.id,
          path,
          mime: img.mime,
          bytes: img.bytes.byteLength,
          sha256: img.sha256,
        });
        images += 1;
      }
      known.set(img.sha256, path);
      return path;
    };

    // 板書錄音（聲音檔大）先留在本機，不上傳
    const cloudMeta = { ...meta, recordings: [] };
    const row = {
      id: existing?.id ?? this.newId(),
      teacher_id: teacher.id,
      title: String(meta.name ?? '未命名'),
      subject: typeof meta.subject === 'string' ? meta.subject : null,
      meta: cloudMeta,
    };
    let saved: CloudProjectRow | null;
    if (existing) {
      saved = await this.backend.updateProject(row, options.force ? null : existing.rev);
      if (!saved) {
        const latest = await this.backend.getProject(existing.id);
        return {
          status: 'conflict',
          cloudId: existing.id,
          cloudRev: latest?.rev ?? existing.rev,
          cloudUpdatedAt: latest?.updated_at ?? existing.updated_at,
        };
      }
    } else {
      saved = await this.backend.insertProject(row);
    }

    const syncChildren = async (table: ChildTable, docs: Record<string, unknown>[]) => {
      const rows: ChildRow[] = [];
      for (const doc of docs) {
        const content = await extractInlineImages(doc, store);
        const id = String(doc.id ?? '');
        if (!id) continue;
        rows.push(
          table === 'chapter'
            ? {
                id,
                project_id: saved.id,
                teacher_id: teacher.id,
                title: String(doc.title ?? '未命名'),
                kind: isExam(doc) ? 'exam' : 'handout',
                content,
              }
            : { id, project_id: saved.id, teacher_id: teacher.id, content },
        );
      }
      if (rows.length) await this.backend.upsertChildren(table, rows);
      const keep = new Set(rows.map((r) => r.id));
      const stale = (await this.backend.listChildren(table, saved.id)).map((r) => r.id).filter((id) => !keep.has(id));
      if (stale.length) await this.backend.deleteChildren(table, saved.id, stale);
    };
    await syncChildren('chapter', await readJsonFiles(zip, 'chapters'));
    await syncChildren('board', await readJsonFiles(zip, 'boards'));

    this.revs.set(saved.id, saved.rev);
    return { status: 'uploaded', cloudId: saved.id, rev: saved.rev, created: !existing, images };
  }

  /** 下載雲端專案，組成 .lectern 格式（圖片還原為 data URL） */
  async downloadProject(cloudId: string): Promise<DownloadResult> {
    const project = await this.backend.getProject(cloudId);
    if (!project) throw new Error('雲端找不到這個專案');
    const load = async (path: string) => {
      const ext = path.split('.').pop()?.toLowerCase() ?? '';
      return { mime: MIME_BY_EXT[ext] ?? 'application/octet-stream', bytes: await this.backend.downloadFile(path) };
    };
    const zip = new JSZip();
    zip.file('project.json', JSON.stringify(project.meta));
    for (const ch of await this.backend.listChildren('chapter', cloudId)) {
      zip.file(`chapters/${ch.id}.json`, JSON.stringify(await restoreInlineImages(ch.content, load)));
    }
    for (const b of await this.backend.listChildren('board', cloudId)) {
      zip.file(`boards/${b.id}.json`, JSON.stringify(await restoreInlineImages(b.content, load)));
    }
    this.revs.set(cloudId, project.rev);
    return {
      zip: await zip.generateAsync({ type: 'uint8array' }),
      localId: String(project.meta.id ?? ''),
      title: project.title,
      rev: project.rev,
    };
  }

  async deleteCloudProject(cloudId: string): Promise<void> {
    await this.backend.deleteProject(cloudId);
    this.revs.delete(cloudId);
  }

  /** 刪除我在雲端的全部資料（圖片檔、專案、考卷紀錄、老師資料） */
  async deleteAllMyData(): Promise<void> {
    const teacher = await this.backend.getTeacher();
    if (!teacher) return;
    const assets = await this.backend.listAssets();
    for (let i = 0; i < assets.length; i += 100) {
      await this.backend.removeFiles(assets.slice(i, i + 100).map((a) => a.path));
    }
    for (const p of await this.backend.listProjects()) this.revs.delete(p.id);
    await this.backend.deleteTeacher(teacher.id);
  }
}
