import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import JSZip from 'jszip';
import {
  CURRENT_SCHEMA_VERSION,
  ProjectMetaSchema,
  RECOMMENDED_PACKS_BY_SUBJECT,
  type ProjectMeta,
  defaultPageSetupForLayout,
} from '../schema/project.js';
import { ChapterDocSchema, type ChapterDoc } from '../schema/chapter.js';
import { BoardSchema, type Board } from '../schema/board.js';
import { migrateBoard, migrateChapterDoc, migrateProjectMeta } from '../schema/version.js';
import type { CreateProjectInput, StorageAdapter } from './adapter.js';

interface LecternDBSchema extends DBSchema {
  projects: {
    key: string;
    value: ProjectMeta;
  };
  chapters: {
    key: string; // `${projectId}:${chapterId}`
    value: { key: string; projectId: string; chapterId: string; doc: ChapterDoc };
    indexes: { 'by-project': string };
  };
  boards: {
    key: string; // `${projectId}:${boardId}`
    value: { key: string; projectId: string; boardId: string; board: Board };
    indexes: { 'by-project': string };
  };
  assets: {
    key: string; // `${projectId}:${assetPath}`
    value: { key: string; projectId: string; assetPath: string; data: Uint8Array };
    indexes: { 'by-project': string };
  };
}

function generateId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}

export class IndexedDbStorageAdapter implements StorageAdapter {
  readonly kind = 'indexeddb' as const;
  private dbPromise: Promise<IDBPDatabase<LecternDBSchema>> | null = null;
  private readonly dbName: string;

  constructor(dbName = 'lectern-workspace') {
    this.dbName = dbName;
  }

  private getDb(): Promise<IDBPDatabase<LecternDBSchema>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<LecternDBSchema>(this.dbName, 1, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('projects')) {
            db.createObjectStore('projects', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('chapters')) {
            const store = db.createObjectStore('chapters', { keyPath: 'key' });
            store.createIndex('by-project', 'projectId');
          }
          if (!db.objectStoreNames.contains('boards')) {
            const store = db.createObjectStore('boards', { keyPath: 'key' });
            store.createIndex('by-project', 'projectId');
          }
          if (!db.objectStoreNames.contains('assets')) {
            const store = db.createObjectStore('assets', { keyPath: 'key' });
            store.createIndex('by-project', 'projectId');
          }
        },
      });
    }
    return this.dbPromise;
  }

  async listProjects(): Promise<ProjectMeta[]> {
    const db = await this.getDb();
    const rawList = await db.getAll('projects');
    return rawList
      .map((item) => migrateProjectMeta(item))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async createProject(input: CreateProjectInput): Promise<ProjectMeta> {
    const now = new Date().toISOString();
    const projectId = generateId('proj');
    const subject = input.subject ?? 'general';
    const enabledPacks = input.enabledPacks ?? RECOMMENDED_PACKS_BY_SUBJECT[subject];
    const firstChapterId = 'ch-1';
    const firstBoardId = 'board-1';

    const meta = ProjectMetaSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: projectId,
      name: input.name.trim(),
      subject,
      enabledPacks,
      layout: input.layout ?? 'handout',
      pageSetup: defaultPageSetupForLayout(input.layout ?? 'handout'),
      styleTheme: input.styleTheme ?? 'buxiban',
      selectedSectionIds: input.selectedSectionIds ?? [],
      grade: input.grade,
      stage: input.stage,
      authorCredit: input.authorCredit ?? '',
      ...(input.audience?.trim() ? { audience: input.audience.trim() } : {}),
      ...(input.bankUnitIds?.length ? { bankUnitIds: input.bankUnitIds } : {}),
      chapters: [{ id: firstChapterId, title: '第 1 章' }],
      boards: [{ id: firstBoardId, title: '教學白板 1' }],
      createdAt: now,
      updatedAt: now,
    });

    const firstChapter = ChapterDocSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: firstChapterId,
      title: '第 1 章',
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, numbered: true },
          content: [{ type: 'text', text: '第 1 章' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '開始編寫教材內容…' }],
        },
      ],
    });

    const firstBoard = BoardSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: firstBoardId,
      title: '教學白板 1',
      aspect: '16:9',
      pages: [
        {
          id: 'page-1',
          layout: 'blank',
          notes: '',
          infinite: false,
          background: { type: 'blank' },
          objects: [],
          steps: [],
        },
      ],
    });

    const db = await this.getDb();
    const tx = db.transaction(['projects', 'chapters', 'boards'], 'readwrite');
    await tx.objectStore('projects').put(meta);
    await tx.objectStore('chapters').put({
      key: `${projectId}:${firstChapterId}`,
      projectId,
      chapterId: firstChapterId,
      doc: firstChapter,
    });
    await tx.objectStore('boards').put({
      key: `${projectId}:${firstBoardId}`,
      projectId,
      boardId: firstBoardId,
      board: firstBoard,
    });
    await tx.done;

    return meta;
  }

  async openProject(projectId: string): Promise<ProjectMeta | null> {
    const db = await this.getDb();
    const raw = await db.get('projects', projectId);
    if (!raw) return null;
    return migrateProjectMeta(raw);
  }

  async saveProjectMeta(meta: ProjectMeta): Promise<ProjectMeta> {
    const updated = ProjectMetaSchema.parse({
      ...meta,
      updatedAt: new Date().toISOString(),
    });
    const db = await this.getDb();
    await db.put('projects', updated);
    return updated;
  }

  async deleteProject(projectId: string): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(['projects', 'chapters', 'boards', 'assets'], 'readwrite');
    await tx.objectStore('projects').delete(projectId);

    for (const storeName of ['chapters', 'boards', 'assets'] as const) {
      const index = tx.objectStore(storeName).index('by-project');
      let cursor = await index.openCursor(projectId);
      while (cursor) {
        await cursor.delete();
        cursor = await cursor.continue();
      }
    }

    await tx.done;
  }

  async loadChapter(projectId: string, chapterId: string): Promise<ChapterDoc | null> {
    const db = await this.getDb();
    const record = await db.get('chapters', `${projectId}:${chapterId}`);
    if (!record) return null;
    return migrateChapterDoc(record.doc);
  }

  async saveChapter(projectId: string, doc: ChapterDoc): Promise<void> {
    const parsed = ChapterDocSchema.parse(doc);
    const db = await this.getDb();
    await db.put('chapters', {
      key: `${projectId}:${parsed.id}`,
      projectId,
      chapterId: parsed.id,
      doc: parsed,
    });
  }

  async deleteChapter(projectId: string, chapterId: string): Promise<void> {
    const db = await this.getDb();
    await db.delete('chapters', `${projectId}:${chapterId}`);
  }

  async loadBoard(projectId: string, boardId: string): Promise<Board | null> {
    const db = await this.getDb();
    const record = await db.get('boards', `${projectId}:${boardId}`);
    if (!record) return null;
    return migrateBoard(record.board);
  }

  async saveBoard(projectId: string, board: Board): Promise<void> {
    const parsed = BoardSchema.parse(board);
    const db = await this.getDb();
    await db.put('boards', {
      key: `${projectId}:${parsed.id}`,
      projectId,
      boardId: parsed.id,
      board: parsed,
    });
  }

  async deleteBoard(projectId: string, boardId: string): Promise<void> {
    const db = await this.getDb();
    await db.delete('boards', `${projectId}:${boardId}`);
  }

  async saveAsset(projectId: string, assetPath: string, data: Uint8Array): Promise<void> {
    const db = await this.getDb();
    await db.put('assets', {
      key: `${projectId}:${assetPath}`,
      projectId,
      assetPath,
      data,
    });
  }

  async loadAsset(projectId: string, assetPath: string): Promise<Uint8Array | null> {
    const db = await this.getDb();
    const record = await db.get('assets', `${projectId}:${assetPath}`);
    return record ? record.data : null;
  }

  async deleteAsset(projectId: string, assetPath: string): Promise<void> {
    const db = await this.getDb();
    await db.delete('assets', `${projectId}:${assetPath}`);
  }

  async exportZip(projectId: string): Promise<Uint8Array> {
    const meta = await this.openProject(projectId);
    if (!meta) {
      throw new Error(`Project not found: ${projectId}`);
    }

    const zip = new JSZip();
    zip.file('project.json', JSON.stringify(meta, null, 2));

    const db = await this.getDb();
    const chapters = await db.getAllFromIndex('chapters', 'by-project', projectId);
    for (const ch of chapters) {
      zip.file(`chapters/${ch.chapterId}.json`, JSON.stringify(ch.doc, null, 2));
    }

    const boards = await db.getAllFromIndex('boards', 'by-project', projectId);
    for (const b of boards) {
      zip.file(`boards/${b.boardId}.json`, JSON.stringify(b.board, null, 2));
    }

    const assets = await db.getAllFromIndex('assets', 'by-project', projectId);
    for (const asset of assets) {
      zip.file(`assets/${asset.assetPath}`, asset.data);
    }

    return zip.generateAsync({ type: 'uint8array' });
  }

  async importZip(zipData: Uint8Array | ArrayBuffer): Promise<ProjectMeta> {
    const zip = await JSZip.loadAsync(zipData);
    const projectFile = zip.file('project.json');
    if (!projectFile) {
      throw new Error('Invalid .lectern archive: missing project.json');
    }

    const rawMeta = JSON.parse(await projectFile.async('string')) as Record<string, unknown>;
    const existing =
      typeof rawMeta.id === 'string' ? await this.openProject(rawMeta.id) : null;
    const targetId = existing ? generateId('proj') : (rawMeta.id as string | undefined) ?? generateId('proj');
    const meta = migrateProjectMeta({ ...rawMeta, id: targetId });

    const chaptersToPut: Array<{ key: string; projectId: string; chapterId: string; doc: ChapterDoc }> = [];
    const boardsToPut: Array<{ key: string; projectId: string; boardId: string; board: Board }> = [];
    const assetsToPut: Array<{ key: string; projectId: string; assetPath: string; data: Uint8Array }> = [];

    for (const [path, file] of Object.entries(zip.files)) {
      if (file.dir) continue;
      if (path.startsWith('chapters/') && path.endsWith('.json')) {
        const rawDoc = JSON.parse(await file.async('string')) as unknown;
        const doc = migrateChapterDoc(rawDoc);
        chaptersToPut.push({
          key: `${targetId}:${doc.id}`,
          projectId: targetId,
          chapterId: doc.id,
          doc,
        });
      } else if (path.startsWith('boards/') && path.endsWith('.json')) {
        const rawBoard = JSON.parse(await file.async('string')) as unknown;
        const board = migrateBoard(rawBoard);
        boardsToPut.push({
          key: `${targetId}:${board.id}`,
          projectId: targetId,
          boardId: board.id,
          board,
        });
      } else if (path.startsWith('assets/')) {
        const assetPath = path.slice('assets/'.length);
        const data = await file.async('uint8array');
        assetsToPut.push({
          key: `${targetId}:${assetPath}`,
          projectId: targetId,
          assetPath,
          data,
        });
      }
    }

    const db = await this.getDb();
    const tx = db.transaction(['projects', 'chapters', 'boards', 'assets'], 'readwrite');
    await tx.objectStore('projects').put(meta);
    for (const item of chaptersToPut) {
      await tx.objectStore('chapters').put(item);
    }
    for (const item of boardsToPut) {
      await tx.objectStore('boards').put(item);
    }
    for (const item of assetsToPut) {
      await tx.objectStore('assets').put(item);
    }

    await tx.done;
    return meta;
  }
}
