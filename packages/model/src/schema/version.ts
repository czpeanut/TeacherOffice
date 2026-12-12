import {
  CURRENT_SCHEMA_VERSION,
  ProjectMetaSchema,
  defaultPageSetupForLayout,
  type ProjectMeta,
} from './project.js';
import { ChapterDocSchema, type ChapterDoc } from './chapter.js';
import { BoardSchema, type Board } from './board.js';

export type MigrationFn = (raw: Record<string, unknown>) => Record<string, unknown>;

const projectMigrations: Record<number, MigrationFn> = {
  // v0 (legacy/unversioned prototype) -> v1
  0: (raw) => {
    const now = new Date().toISOString();
    return {
      ...raw,
      schemaVersion: 1,
      subject: raw.subject ?? 'general',
      enabledPacks: raw.enabledPacks ?? [],
      createdAt: raw.createdAt ?? now,
      updatedAt: raw.updatedAt ?? now,
    };
  },
  // v1 -> v2: page setup (paper / orientation / margins / header) is stored on the project so the
  // editor page view and print preview share it. Derived from the layout preset.
  1: (raw) => ({
    ...raw,
    schemaVersion: 2,
    pageSetup: raw.pageSetup ?? defaultPageSetupForLayout(raw.layout as string | undefined),
  }),
  // v2 -> v3: 板書錄音清單（事件與音訊存於資產）
  2: (raw) => ({
    ...raw,
    schemaVersion: 3,
    recordings: Array.isArray(raw.recordings) ? raw.recordings : [],
  }),
  // v3 -> v4: 新增 'exam-single'（A4 單欄考卷）版面；既有資料不需轉換
  3: (raw) => ({ ...raw, schemaVersion: 4 }),
  // v4 -> v5: 圖片 figure 新增選填 imageWidth（段考附圖依原圖寬度縮放）；既有資料不需轉換
  4: (raw) => ({ ...raw, schemaVersion: 5 }),
  // v5 -> v6: 新增選填施測對象（班級名稱）、段考題庫章節，以及題目 sourceRef／qtype 屬性；既有資料不需轉換
  5: (raw) => ({ ...raw, schemaVersion: 6 }),
};

export function migrateProjectMeta(rawInput: unknown): ProjectMeta {
  if (typeof rawInput !== 'object' || rawInput === null) {
    throw new Error('Invalid project metadata: expected object');
  }

  let current = { ...(rawInput as Record<string, unknown>) };
  let version = typeof current.schemaVersion === 'number' ? current.schemaVersion : 0;

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Project schemaVersion ${version} is newer than supported version ${CURRENT_SCHEMA_VERSION}`,
    );
  }

  while (version < CURRENT_SCHEMA_VERSION) {
    const migrate = projectMigrations[version];
    if (!migrate) {
      throw new Error(`No migration path from project schemaVersion ${version}`);
    }
    current = migrate(current);
    version = typeof current.schemaVersion === 'number' ? current.schemaVersion : version + 1;
  }

  const LEGACY_THEME_MAP: Record<string, string> = {
    'classic-bw': 'buxiban',
    'academic-blue': 'textbook',
    'warm-editorial': 'magazine',
    'coral-note': 'notebook',
    'minimal-clean': 'academic',
  };
  const VALID_THEMES = new Set(['buxiban', 'magazine', 'notebook', 'textbook', 'academic']);
  if (typeof current.styleTheme === 'string' && !VALID_THEMES.has(current.styleTheme)) {
    current.styleTheme = LEGACY_THEME_MAP[current.styleTheme] ?? 'buxiban';
  }
  if (!Array.isArray(current.selectedSectionIds)) {
    current.selectedSectionIds = [];
  }

  return ProjectMetaSchema.parse(current);
}

export function migrateChapterDoc(rawInput: unknown): ChapterDoc {
  if (typeof rawInput !== 'object' || rawInput === null) {
    throw new Error('Invalid chapter document: expected object');
  }
  const current = { ...(rawInput as Record<string, unknown>) };
  const version = typeof current.schemaVersion === 'number' ? current.schemaVersion : 1;
  current.schemaVersion = version;
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Chapter schemaVersion ${version} is newer than supported version ${CURRENT_SCHEMA_VERSION}`,
    );
  }
  return ChapterDocSchema.parse(current);
}

export function migrateBoard(rawInput: unknown): Board {
  if (typeof rawInput !== 'object' || rawInput === null) {
    throw new Error('Invalid board document: expected object');
  }
  const current = { ...(rawInput as Record<string, unknown>) };
  const version = typeof current.schemaVersion === 'number' ? current.schemaVersion : 1;
  current.schemaVersion = version;
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Board schemaVersion ${version} is newer than supported version ${CURRENT_SCHEMA_VERSION}`,
    );
  }
  return BoardSchema.parse(current);
}
