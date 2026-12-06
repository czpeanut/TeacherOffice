import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  FileSystemStorageAdapter,
  IndexedDbStorageAdapter,
  isFileSystemAccessSupported,
  type ProjectMeta,
  type StorageAdapter,
} from '@lectern/model';
import {
  buildConceptHandoutContent,
  CURRICULUM_CONCEPTS,
  importWordFileToChapterDoc,
  PROJECT_TEMPLATES,
} from '@lectern/packs';
import { Badge, Button, Card } from '@lectern/ui';
import {
  Download,
  FileArchive,
  FolderOpen,
  HardDrive,
  Plus,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  CreateProjectModal,
  type CreateProjectWithTemplateInput,
} from './components/CreateProjectModal.js';
import { WorkspaceView } from './components/WorkspaceView.js';
import { LAYOUT_LABELS, PACK_LABELS, SUBJECT_LABELS } from './labels.js';

function triggerDownload(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const idbStorage = useMemo(() => new IndexedDbStorageAdapter(), []);
  const [activeStorage, setActiveStorage] = useState<StorageAdapter>(idbStorage);
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [currentProject, setCurrentProject] = useState<ProjectMeta | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wordInputRef = useRef<HTMLInputElement>(null);

  const fsSupported = isFileSystemAccessSupported();

  const refreshProjects = useCallback(async () => {
    const list = await idbStorage.listProjects();
    setProjects(list);
  }, [idbStorage]);

  useEffect(() => {
    refreshProjects();
  }, [refreshProjects]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleCreateProject = async (input: CreateProjectWithTemplateInput) => {
    setErrorMsg(null);
    const created = await idbStorage.createProject(input);
    const concept = input.conceptId
      ? CURRICULUM_CONCEPTS.find((c) => c.id === input.conceptId)
      : undefined;
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === input.templateId);
    if (concept) {
      await idbStorage.saveChapter(created.id, {
        schemaVersion: 1,
        id: 'ch-1',
        title: `${concept.gradeLabel}｜${concept.conceptTitle}`,
        type: 'doc',
        content: buildConceptHandoutContent(concept),
      });
    } else if (tpl) {
      await idbStorage.saveChapter(created.id, {
        schemaVersion: 1,
        id: 'ch-1',
        title: input.scope || created.name,
        type: 'doc',
        content: tpl.buildChapterContent(input.scope),
      });
    }
    await refreshProjects();
    setActiveStorage(idbStorage);
    setCurrentProject(created);
  };

  const handleDeleteProject = async (projectId: string) => {
    await idbStorage.deleteProject(projectId);
    await refreshProjects();
  };

  const handleExportZip = async (project: ProjectMeta) => {
    const bytes = await activeStorage.exportZip(project.id);
    const safeName = project.name.replace(/[\\/:*?"<>|]/g, '_');
    triggerDownload(bytes, `${safeName}.lectern`);
  };

  const handleImportZipChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const imported = await idbStorage.importZip(buffer);
      await refreshProjects();
      setActiveStorage(idbStorage);
      setCurrentProject(imported);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '匯入 .lectern 檔案失敗');
    } finally {
      e.target.value = '';
    }
  };

  const handleOpenWordFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const doc = await importWordFileToChapterDoc(buffer, file.name);
      const created = await idbStorage.createProject({ name: doc.title });
      const updatedMeta = await idbStorage.saveProjectMeta({
        ...created,
        chapters: [{ id: doc.id, title: doc.title }],
      });
      await idbStorage.saveChapter(created.id, doc);
      await refreshProjects();
      setActiveStorage(idbStorage);
      setCurrentProject(updatedMeta);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '讀取 Word 檔案 (.docx / .doc) 失敗');
    } finally {
      e.target.value = '';
    }
  };

  const handleOpenLocalFolder = async () => {
    setErrorMsg(null);
    try {
      const picker = (
        window as unknown as { showDirectoryPicker: () => Promise<unknown> }
      ).showDirectoryPicker;
      const dirHandle = await picker();
      const fsAdapter = new FileSystemStorageAdapter(dirHandle);
      const existing = await fsAdapter.openProject('current');
      if (existing) {
        setActiveStorage(fsAdapter);
        setCurrentProject(existing);
      } else {
        const created = await fsAdapter.createProject({ name: '本機資料夾專案' });
        setActiveStorage(fsAdapter);
        setCurrentProject(created);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setErrorMsg(err instanceof Error ? err.message : '無法開啟本機資料夾');
    }
  };

  if (currentProject) {
    return (
      <WorkspaceView
        project={currentProject}
        storage={activeStorage}
        onBack={() => {
          setCurrentProject(null);
          setActiveStorage(idbStorage);
          refreshProjects();
        }}
        onExportZip={handleExportZip}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img src="./icon.svg" alt="Lectern" className="h-10 w-10 rounded-xl shadow-xs" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">講台 Lectern</h1>
              <p className="text-xs text-slate-500">
                各科目教師專用教材編輯（Word 替代）＋ 教學簡報白板（PowerPoint 替代）
              </p>
            </div>
          </div>

          <Badge tone={online ? 'emerald' : 'amber'}>
            {online ? (
              <span className="inline-flex items-center gap-1">
                <Wifi className="h-3.5 w-3.5" /> 離線就緒（PWA）
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <WifiOff className="h-3.5 w-3.5" /> 離線模式
              </span>
            )}
          </Badge>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        )}

        <section className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">專案管理</h2>
            <p className="text-sm text-slate-500">
              所有資料儲存於本機，支援離線備課與上課。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".lectern,.zip"
              onChange={handleImportZipChange}
              className="hidden"
            />
            <input
              ref={wordInputRef}
              type="file"
              accept=".docx,.doc"
              onChange={handleOpenWordFile}
              className="hidden"
            />
            <Button
              variant="secondary"
              onClick={() => wordInputRef.current?.click()}
            >
              <FileArchive className="h-4 w-4 text-indigo-600" />
              開啟 Word (.docx / .doc)
            </Button>
            <Button
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileArchive className="h-4 w-4" />
              匯入 .lectern 檔
            </Button>
            {fsSupported && (
              <Button variant="secondary" onClick={handleOpenLocalFolder}>
                <FolderOpen className="h-4 w-4" />
                開啟本機資料夾
              </Button>
            )}
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              新建專案
            </Button>
          </div>
        </section>

        <section>
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-600">
            <HardDrive className="h-4 w-4" />
            最近使用（瀏覽器本機 IndexedDB）
          </div>

          {projects.length === 0 ? (
            <Card className="flex flex-col items-center justify-center border-dashed p-12 text-center">
              <p className="mb-2 text-base font-medium text-slate-700">尚無教材專案</p>
              <p className="mb-5 max-w-md text-sm text-slate-500">
                點選「新建專案」開始製作講義、考卷與備課簡報，或匯入現有的 `.lectern` 專案檔。
              </p>
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="h-4 w-4" />
                建立第一個專案
              </Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {projects.map((proj) => (
                <Card
                  key={proj.id}
                  className="flex flex-col justify-between p-5 transition-shadow hover:shadow-md"
                >
                  <div>
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900">{proj.name}</h3>
                      <Badge tone="indigo">{SUBJECT_LABELS[proj.subject]}</Badge>
                    </div>
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      <Badge tone="slate">{LAYOUT_LABELS[proj.layout]}</Badge>
                      {proj.enabledPacks.map((pack) => (
                        <Badge key={pack} tone="emerald">
                          {PACK_LABELS[pack].name}
                        </Badge>
                      ))}
                    </div>
                    <p className="text-xs text-slate-500">
                      {proj.chapters.length} 章 · {proj.boards.length} 份白板 · 更新於{' '}
                      {new Date(proj.updatedAt).toLocaleString('zh-TW')}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <Button
                      size="sm"
                      onClick={() => {
                        setActiveStorage(idbStorage);
                        setCurrentProject(proj);
                      }}
                    >
                      開啟專案
                    </Button>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleExportZip(proj)}
                        title="匯出 .lectern"
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteProject(proj.id)}
                        title="刪除專案"
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>

      <CreateProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreateProject}
      />
    </div>
  );
}
