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

export function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

interface DirectoryHandleLike {
  name: string;
  getDirectoryHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<DirectoryHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
  removeEntry(name: string): Promise<void>;
  values(): AsyncIterableIterator<DirectoryHandleLike | FileHandleLike>;
}

interface FileHandleLike {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(data: string | Uint8Array): Promise<void>;
    close(): Promise<void>;
  }>;
}

async function readJsonFile(dir: DirectoryHandleLike, filename: string): Promise<unknown | null> {
  try {
    const handle = await dir.getFileHandle(filename);
    const file = await handle.getFile();
    return JSON.parse(await file.text()) as unknown;
  } catch {
    return null;
  }
}

async function writeJsonFile(
  dir: DirectoryHandleLike,
  filename: string,
  data: unknown,
): Promise<void> {
  const handle = await dir.getFileHandle(filename, { create: true });
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(data, null, 2));
  await writable.close();
}

export class FileSystemStorageAdapter implements StorageAdapter {
  readonly kind = 'filesystem' as const;
  private readonly rootDir: DirectoryHandleLike;

  constructor(rootDir: unknown) {
    this.rootDir = rootDir as DirectoryHandleLike;
  }

  async listProjects(): Promise<ProjectMeta[]> {
    const meta = await this.openProject('current');
    return meta ? [meta] : [];
  }

  async createProject(input: CreateProjectInput): Promise<ProjectMeta> {
    const now = new Date().toISOString();
    const subject = input.subject ?? 'general';
    const enabledPacks = input.enabledPacks ?? RECOMMENDED_PACKS_BY_SUBJECT[subject];
    const meta = ProjectMetaSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: `fs-${Date.now().toString(36)}`,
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
      chapters: [{ id: 'ch-1', title: '第 1 章' }],
      boards: [{ id: 'board-1', title: '教學白板 1' }],
      createdAt: now,
      updatedAt: now,
    });

    await writeJsonFile(this.rootDir, 'project.json', meta);
    await this.saveChapter(meta.id, {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: 'ch-1',
      title: '第 1 章',
      type: 'doc',
      content: [],
    });
    await this.saveBoard(meta.id, {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: 'board-1',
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

    return meta;
  }

  async openProject(_projectId: string): Promise<ProjectMeta | null> {
    const raw = await readJsonFile(this.rootDir, 'project.json');
    if (!raw) return null;
    return migrateProjectMeta(raw);
  }

  async saveProjectMeta(meta: ProjectMeta): Promise<ProjectMeta> {
    const updated = ProjectMetaSchema.parse({
      ...meta,
      updatedAt: new Date().toISOString(),
    });
    await writeJsonFile(this.rootDir, 'project.json', updated);
    return updated;
  }

  async deleteProject(_projectId: string): Promise<void> {
    throw new Error('Deleting a local folder project is not supported via File System Access API');
  }

  async loadChapter(_projectId: string, chapterId: string): Promise<ChapterDoc | null> {
    try {
      const dir = await this.rootDir.getDirectoryHandle('chapters');
      const raw = await readJsonFile(dir, `${chapterId}.json`);
      return raw ? migrateChapterDoc(raw) : null;
    } catch {
      return null;
    }
  }

  async saveChapter(_projectId: string, doc: ChapterDoc): Promise<void> {
    const parsed = ChapterDocSchema.parse(doc);
    const dir = await this.rootDir.getDirectoryHandle('chapters', { create: true });
    await writeJsonFile(dir, `${parsed.id}.json`, parsed);
  }

  async deleteChapter(_projectId: string, chapterId: string): Promise<void> {
    const dir = await this.rootDir.getDirectoryHandle('chapters');
    await dir.removeEntry(`${chapterId}.json`);
  }

  async loadBoard(_projectId: string, boardId: string): Promise<Board | null> {
    try {
      const dir = await this.rootDir.getDirectoryHandle('boards');
      const raw = await readJsonFile(dir, `${boardId}.json`);
      return raw ? migrateBoard(raw) : null;
    } catch {
      return null;
    }
  }

  async saveBoard(_projectId: string, board: Board): Promise<void> {
    const parsed = BoardSchema.parse(board);
    const dir = await this.rootDir.getDirectoryHandle('boards', { create: true });
    await writeJsonFile(dir, `${parsed.id}.json`, parsed);
  }

  async deleteBoard(_projectId: string, boardId: string): Promise<void> {
    const dir = await this.rootDir.getDirectoryHandle('boards');
    await dir.removeEntry(`${boardId}.json`);
  }

  async saveAsset(_projectId: string, assetPath: string, data: Uint8Array): Promise<void> {
    const dir = await this.rootDir.getDirectoryHandle('assets', { create: true });
    const handle = await dir.getFileHandle(assetPath, { create: true });
    const writable = await handle.createWritable();
    await writable.write(data);
    await writable.close();
  }

  async loadAsset(_projectId: string, assetPath: string): Promise<Uint8Array | null> {
    try {
      const dir = await this.rootDir.getDirectoryHandle('assets');
      const handle = await dir.getFileHandle(assetPath);
      const file = await handle.getFile();
      return new Uint8Array(await file.arrayBuffer());
    } catch {
      return null;
    }
  }

  async deleteAsset(_projectId: string, assetPath: string): Promise<void> {
    try {
      const dir = await this.rootDir.getDirectoryHandle('assets');
      await dir.removeEntry(assetPath);
    } catch {
      // 已不存在
    }
  }

  async exportZip(projectId: string): Promise<Uint8Array> {
    const meta = await this.openProject(projectId);
    if (!meta) throw new Error('Project not found in directory');
    const zip = new JSZip();
    zip.file('project.json', JSON.stringify(meta, null, 2));
    for (const ch of meta.chapters) {
      const doc = await this.loadChapter(projectId, ch.id);
      if (doc) zip.file(`chapters/${ch.id}.json`, JSON.stringify(doc, null, 2));
    }
    for (const b of meta.boards) {
      const board = await this.loadBoard(projectId, b.id);
      if (board) zip.file(`boards/${b.id}.json`, JSON.stringify(board, null, 2));
    }
    for (const rec of meta.recordings) {
      for (const asset of [rec.dataAsset, rec.audioAsset]) {
        if (!asset) continue;
        const data = await this.loadAsset(projectId, asset);
        if (data) zip.file(`assets/${asset}`, data);
      }
    }
    return zip.generateAsync({ type: 'uint8array' });
  }

  async importZip(_zipData: Uint8Array | ArrayBuffer): Promise<ProjectMeta> {
    throw new Error('Use IndexedDbStorageAdapter.importZip or extract directly into folder');
  }
}
