import type { Board } from '../schema/board.js';
import type { ChapterDoc } from '../schema/chapter.js';
import type {
  DocumentStyleTheme,
  LayoutPreset,
  ProjectMeta,
  Subject,
  SubjectPack,
} from '../schema/project.js';

export interface CreateProjectInput {
  name: string;
  subject?: Subject;
  enabledPacks?: SubjectPack[];
  layout?: LayoutPreset;
  styleTheme?: DocumentStyleTheme;
  selectedSectionIds?: string[];
  grade?: number;
  stage?: 'junior_high' | 'senior_high';
  authorCredit?: string;
  audience?: string;
  bankUnitIds?: string[];
}

export interface StorageAdapter {
  readonly kind: 'indexeddb' | 'filesystem';
  listProjects(): Promise<ProjectMeta[]>;
  createProject(input: CreateProjectInput): Promise<ProjectMeta>;
  openProject(projectId: string): Promise<ProjectMeta | null>;
  saveProjectMeta(meta: ProjectMeta): Promise<ProjectMeta>;
  deleteProject(projectId: string): Promise<void>;

  loadChapter(projectId: string, chapterId: string): Promise<ChapterDoc | null>;
  saveChapter(projectId: string, doc: ChapterDoc): Promise<void>;
  deleteChapter(projectId: string, chapterId: string): Promise<void>;

  loadBoard(projectId: string, boardId: string): Promise<Board | null>;
  saveBoard(projectId: string, board: Board): Promise<void>;
  deleteBoard(projectId: string, boardId: string): Promise<void>;

  saveAsset(projectId: string, assetPath: string, data: Uint8Array): Promise<void>;
  loadAsset(projectId: string, assetPath: string): Promise<Uint8Array | null>;
  deleteAsset(projectId: string, assetPath: string): Promise<void>;

  exportZip(projectId: string): Promise<Uint8Array>;
  importZip(zipData: Uint8Array | ArrayBuffer): Promise<ProjectMeta>;
}
