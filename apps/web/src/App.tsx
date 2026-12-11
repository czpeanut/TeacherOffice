import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  FileSystemStorageAdapter,
  IndexedDbStorageAdapter,
  isFileSystemAccessSupported,
  type ProjectMeta,
  type StorageAdapter,
} from '@lectern/model';
import { DOCUMENT_STYLE_THEMES } from '@lectern/editor';
import {
  buildExamFromModulesContent,
  buildMultiModuleChapterContent,
  fetchTextbookModule,
  describeWordImportReport,
  importWordFileWithReport,
} from '@lectern/packs';
import { Badge, Button, Card, RollingTriangleLoader } from '@lectern/ui';
import {
  Cloud,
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
  type CreateHandoutSubmitPayload,
} from './components/CreateProjectModal.js';
import { WorkspaceView } from './components/WorkspaceView.js';
import { CloudPanel } from './cloud/CloudPanel.js';
import { useCloud } from './cloud/useCloud.js';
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
  const [layoutLoading, setLayoutLoading] = useState<string | null>(null);
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cloud = useCloud();
  const [cloudOpen, setCloudOpen] = useState(false);
  // 從 Google 登入回來時自動打開雲端面板
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('code')) setCloudOpen(true);
  }, []);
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

  const handleCreateProject = async (payload: CreateHandoutSubmitPayload) => {
    setErrorMsg(null);
    setModalOpen(false);
    setLayoutLoading('正在依所選版型鋪排模組化觀念與例題…');
    try {
      const [modules] = await Promise.all([
        payload.selectedModulePaths.length > 0
          ? Promise.all(payload.selectedModulePaths.map((p) => fetchTextbookModule(p)))
          : Promise.resolve([]),
        new Promise<void>((resolve) => setTimeout(resolve, 550)),
      ]);

      const created = await idbStorage.createProject({
        name: payload.name,
        subject: payload.subject,
        enabledPacks: payload.enabledPacks,
        layout: payload.layout,
        styleTheme: payload.styleTheme,
        selectedSectionIds: payload.selectedSectionIds,
        grade: payload.grade,
        stage: payload.stage,
        authorCredit: payload.authorCredit,
      });

      const content =
        modules.length > 0
          ? payload.docMode === 'exam'
            ? buildExamFromModulesContent(modules, payload.name)
            : buildMultiModuleChapterContent(modules)
          : [
              {
                type: 'titleBar',
                attrs: {
                  unitLabel: '單元 1',
                  title: payload.name,
                  subtitle: SUBJECT_LABELS[payload.subject],
                },
              },
              {
                type: 'callout',
                attrs: { variant: 'concept', title: '核心觀念（可直接修改內容）' },
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: '點此輸入或修改核心觀念重點…' }],
                  },
                ],
              },
              {
                type: 'example',
                attrs: { id: 'ex-starter-1', title: '隨堂例題' },
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: '（請輸入例題題目內容）' }],
                  },
                  {
                    type: 'solution',
                    attrs: { teacherOnly: true, shortAnswer: '' },
                    content: [
                      { type: 'paragraph', content: [{ type: 'text', text: '（請輸入教師詳解）' }] },
                    ],
                  },
                ],
              },
            ];

      await idbStorage.saveChapter(created.id, {
        schemaVersion: 1,
        id: 'ch-1',
        title: payload.name,
        type: 'doc',
        content: content as Parameters<typeof idbStorage.saveChapter>[1]['content'],
      });
      await refreshProjects();
      setActiveStorage(idbStorage);
      setCurrentProject(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '建立講義失敗');
    } finally {
      setLayoutLoading(null);
    }
  };

  const handleDeleteProject = async (projectId: string, name: string) => {
    if (!window.confirm(`確定要刪除講義「${name}」嗎？`)) return;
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
      const { doc, report } = await importWordFileWithReport(buffer, file.name);
      const created = await idbStorage.createProject({ name: doc.title });
      const updatedMeta = await idbStorage.saveProjectMeta({
        ...created,
        chapters: [{ id: doc.id, title: doc.title }],
      });
      await idbStorage.saveChapter(created.id, doc);
      await refreshProjects();
      setActiveStorage(idbStorage);
      setCurrentProject(updatedMeta);
      const notice = describeWordImportReport(report);
      if (notice) window.alert(notice);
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
        const created = await fsAdapter.createProject({ name: '本機資料夾講義' });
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
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img src="./icon.svg" alt="課頁 PageOut" className="h-9 w-9 sm:h-10 sm:w-10 shrink-0 border border-slate-300" />
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-950 truncate">課頁 PageOut</h1>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                各科目教師講義編製、模組化觀念排版與教學白板系統
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCloudOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:border-[#12766e] hover:text-[#12766e] cursor-pointer"
            title="雲端備份：登入 Google 帳號，換電腦也能取回講義"
            data-cloud-open=""
          >
            <Cloud className={`h-4 w-4 ${cloud.user ? 'text-[#12766e]' : ''}`} />
            <span className="hidden sm:inline max-w-40 truncate">{cloud.user ? (cloud.teacher?.display_name ?? cloud.user.email) : '雲端備份'}</span>
          </button>
          <Badge tone={online ? 'emerald' : 'amber'}>
            {online ? (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Wifi className="h-3.5 w-3.5" /> <span className="hidden sm:inline">離線就緒（PWA）</span><span className="sm:hidden">就緒</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <WifiOff className="h-3.5 w-3.5" /> 離線
              </span>
            )}
          </Badge>
          </div>
        </div>
        <div className="h-1 w-full lectern-gradient-bar" />
      </header>

      <main className="mx-auto max-w-5xl space-y-5 sm:space-y-6 px-3 py-5 sm:px-6 sm:py-8 lectern-enter">
        {errorMsg && (
          <div className="border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        )}

        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-950">我的講義與試卷</h2>
            <p className="text-xs sm:text-sm text-slate-500">
              勾選課綱章節自動鋪排模組化觀念與例題，隨時抽題擴充、一鍵輸出學生版與教師版 PDF。
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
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
              className="justify-center text-xs sm:text-sm"
            >
              <FileArchive className="h-4 w-4 text-indigo-700 shrink-0" />
              <span className="truncate">開啟 Word</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              className="justify-center text-xs sm:text-sm"
            >
              <FileArchive className="h-4 w-4 text-slate-600 shrink-0" />
              <span className="truncate">匯入講義檔</span>
            </Button>
            {fsSupported && (
              <Button variant="secondary" onClick={handleOpenLocalFolder} className="col-span-2 sm:col-span-1 justify-center text-xs sm:text-sm">
                <FolderOpen className="h-4 w-4 shrink-0" />
                開啟本機資料夾
              </Button>
            )}
            <Button onClick={() => setModalOpen(true)} className="col-span-2 sm:col-span-1 justify-center">
              <Plus className="h-4 w-4 shrink-0" />
              編製新講義／試卷
            </Button>
          </div>
        </section>

        <section>
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-600">
            <HardDrive className="h-4 w-4" />
            最近編修（儲存於本機瀏覽器 IndexedDB）
          </div>

          {projects.length === 0 ? (
            <Card className="flex flex-col items-center justify-center border-dashed p-12 text-center">
              <p className="mb-2 text-base font-bold text-slate-800">尚無講義或試卷</p>
              <p className="mb-5 max-w-md text-sm text-slate-500">
                點選「編製新講義／試卷」勾選章節與美編版型，系統將自動為您鋪排模組化觀念、例題與基礎練習題。
              </p>
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="h-4 w-4" />
                編製第一份講義
              </Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {projects.map((proj) => {
                const themePreset = DOCUMENT_STYLE_THEMES[proj.styleTheme ?? 'buxiban'];
                const sectionCount = proj.selectedSectionIds?.length ?? 0;
                return (
                  <Card
                    key={proj.id}
                    className="flex flex-col justify-between p-5 hover:border-slate-900 hover:shadow-[4px_4px_0px_#0f172a]"
                  >
                    <div>
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <h3 className="text-base font-extrabold text-slate-950">{proj.name}</h3>
                        <Badge tone="indigo">{SUBJECT_LABELS[proj.subject]}</Badge>
                      </div>
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        <Badge tone="slate">{LAYOUT_LABELS[proj.layout]}</Badge>
                        {themePreset && <Badge tone="slate">{themePreset.shortName}</Badge>}
                        {sectionCount > 0 && (
                          <Badge tone="amber">已選 {sectionCount} 節範圍</Badge>
                        )}
                        {proj.enabledPacks.map((pack) => (
                          <Badge key={pack} tone="emerald">
                            {PACK_LABELS[pack].name}
                          </Badge>
                        ))}
                      </div>
                      <p className="text-xs text-slate-500">
                        {proj.chapters.length} 單元 · {proj.boards.length} 份白板 · 更新於{' '}
                        {new Date(proj.updatedAt).toLocaleString('zh-TW')}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3">
                      <Button
                        size="sm"
                        onClick={() => {
                          setActiveStorage(idbStorage);
                          setCurrentProject(proj);
                        }}
                      >
                        進入編修 →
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
                          onClick={() => handleDeleteProject(proj.id, proj.name)}
                          title="刪除講義"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {cloudOpen && (
        <CloudPanel
          cloud={cloud}
          storage={idbStorage}
          localProjects={projects}
          onClose={() => setCloudOpen(false)}
          onLocalChanged={refreshProjects}
        />
      )}

      <CreateProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreateProject}
      />

      {layoutLoading && (
        <RollingTriangleLoader
          fullScreen
          label={layoutLoading}
          sublabel="自動載入觀念框、視覺圖表、例題詳解與基礎練習題"
        />
      )}
    </div>
  );
}
