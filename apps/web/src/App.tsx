import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  FileSystemStorageAdapter,
  IndexedDbStorageAdapter,
  isExamLayout,
  isFileSystemAccessSupported,
  isTwoColumnLayout,
  type ProjectMeta,
  type StorageAdapter,
} from '@lectern/model';
import { DOCUMENT_STYLE_THEMES, EXAM_STYLE_THEMES } from '@lectern/editor';
import {
  buildAssistedExamContent,
  inlineOleqsFigures,
  oleqsResultToModules,
  buildAssistedHandoutContent,
  fetchTextbookModule,
  describeWordImportReport,
  importWordFileWithReport,
} from '@lectern/packs';
import { Badge, Button, Card, RollingTriangleLoader } from '@lectern/ui';
import {
  BookOpen,
  Cloud,
  Download,
  FileArchive,
  FileText,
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
  type DocMode,
} from './components/CreateProjectModal.js';
import { WorkspaceView } from './components/WorkspaceView.js';
import { CloudPanel } from './cloud/CloudPanel.js';
import { useCloud } from './cloud/useCloud.js';
import { createBankSource, type BankAccess } from './cloud/bankSource.js';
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

function buildBlankExamContent(title: string) {
  return [
    {
      type: 'examHeader',
      attrs: {
        schoolName: '',
        examTitle: title,
        subjectLabel: '',
        showStudentFields: true,
        showScoreBox: true,
        bindingLine: false,
      },
    },
    { type: 'subtitleBar', attrs: { tag: '一', title: '單一選擇題', note: '每題 4 分，共 40 分' } },
    { type: 'paragraph' },
  ];
}

export function App() {
  const idbStorage = useMemo(() => new IndexedDbStorageAdapter(), []);
  const [activeStorage, setActiveStorage] = useState<StorageAdapter>(idbStorage);
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [currentProject, setCurrentProject] = useState<ProjectMeta | null>(null);
  const [createMode, setCreateMode] = useState<DocMode | null>(null);
  const [layoutLoading, setLayoutLoading] = useState<string | null>(null);
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cloud = useCloud();
  const [cloudOpen, setCloudOpen] = useState(false);
  const { load: loadCloud } = cloud;
  const bankSource = useMemo(() => createBankSource(async () => (await loadCloud()).backend), [loadCloud]);
  const bankAccess: BankAccess = useMemo(
    () => ({
      source: bankSource,
      state:
        cloud.status === 'signedIn'
          ? cloud.beta === 'denied'
            ? 'beta'
            : cloud.teacher
              ? 'ready'
              : 'consent'
          : cloud.status === 'loading'
            ? 'loading'
            : 'signedOut',
      onLogin: () => setCloudOpen(true),
    }),
    [bankSource, cloud.status, cloud.teacher, cloud.beta],
  );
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
    setCreateMode(null);
    setLayoutLoading(payload.manual ? `正在建立空白${payload.docMode === 'exam' ? '考卷' : '講義'}…` : payload.docMode === 'exam' ? '正在依所選範圍抽題組卷…' : '正在依所選範圍與樣式鋪排觀念與例題…');
    try {
      const [textbookModules, bankModules] = await Promise.all([
        payload.selectedModulePaths.length > 0
          ? Promise.all(payload.selectedModulePaths.map((p) => fetchTextbookModule(p)))
          : Promise.resolve([]),
        payload.bankUnitIds?.length
          ? bankSource
              .pick({
                unitIds: payload.bankUnitIds,
                levels: payload.examLevels ?? ['basic'],
                typeCounts: payload.examTypeCounts ?? {},
                excluded: payload.bankUnitIds.flatMap((id) =>
                  (payload.excludedTypesByModule?.[`oleqs-${id}`] ?? []).map((t) => `${id}::${t}`),
                ),
              })
              .then((result) => oleqsResultToModules(result))
          : Promise.resolve([]),
        new Promise<void>((resolve) => setTimeout(resolve, payload.manual ? 200 : 550)),
      ]);
      const modules = [...textbookModules, ...bankModules];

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
        audience: payload.audience,
        bankUnitIds: payload.bankUnitIds,
      });

      const content =
        modules.length > 0
          ? payload.docMode === 'exam'
            ? buildAssistedExamContent(modules, payload.name, {
                levels: payload.examLevels ?? ['basic'],
                typeCounts: payload.examTypeCounts,
                excludedTypesByModule: payload.excludedTypesByModule,
                includeDetail: payload.includeDetail ?? false,
                twoColumn: isTwoColumnLayout(payload.layout),
              })
            : buildAssistedHandoutContent(modules, {
                conceptIdsByModule: payload.conceptIdsByModule,
                includeExamples: payload.includeExamples ?? true,
                includeBasicExercises: payload.includeBasicExercises ?? true,
                includeExerciseDetail: payload.includeDetail ?? false,
              })
          : payload.docMode === 'exam'
            ? buildBlankExamContent(payload.name)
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
        content: (await inlineOleqsFigures(content, bankSource.image)) as Parameters<typeof idbStorage.saveChapter>[1]['content'],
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
      <>
      <WorkspaceView
        project={currentProject}
        storage={activeStorage}
        onBack={() => {
          setCurrentProject(null);
          setActiveStorage(idbStorage);
          refreshProjects();
        }}
        onExportZip={handleExportZip}
        bank={bankAccess}
      />
      {cloudOpen && (
        <CloudPanel
          cloud={cloud}
          storage={idbStorage}
          localProjects={projects}
          onClose={() => setCloudOpen(false)}
          onLocalChanged={refreshProjects}
        />
      )}
      </>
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

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="新增">
          <button
            type="button"
            onClick={() => setCreateMode('handout')}
            data-create-open="handout"
            className="group flex items-center gap-4 border-2 border-[#12766e] bg-[#12766e] p-4 sm:p-5 text-left text-white transition-all hover:shadow-[5px_5px_0px_#0f172a] cursor-pointer"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center border-2 border-white/80">
              <BookOpen className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg sm:text-xl font-extrabold">新增講義</span>
              <span className="block text-xs sm:text-sm text-white/80">手工排版或依章節觀念自動鋪排</span>
            </span>
            <Plus className="h-6 w-6 shrink-0 transition-transform group-hover:rotate-90" />
          </button>
          <button
            type="button"
            onClick={() => setCreateMode('exam')}
            data-create-open="exam"
            className="group flex items-center gap-4 border-2 border-slate-900 bg-white p-4 sm:p-5 text-left text-slate-950 transition-all hover:shadow-[5px_5px_0px_#0f172a] cursor-pointer"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center border-2 border-slate-900">
              <FileText className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg sm:text-xl font-extrabold">新增考卷</span>
              <span className="block text-xs sm:text-sm text-slate-500">手工出題或依範圍與難度自動組卷</span>
            </span>
            <Plus className="h-6 w-6 shrink-0 transition-transform group-hover:rotate-90" />
          </button>
        </section>

        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-base sm:text-lg font-extrabold text-slate-950">我的講義與試卷</h2>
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
              <p className="max-w-md text-sm text-slate-500">
                從上方「新增講義」或「新增考卷」開始。
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {projects.map((proj) => {
                const themePreset = (isExamLayout(proj.layout) ? EXAM_STYLE_THEMES : DOCUMENT_STYLE_THEMES)[
                  proj.styleTheme ?? 'buxiban'
                ];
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

      <CreateProjectModal
        mode={createMode}
        onClose={() => setCreateMode(null)}
        onCreate={handleCreateProject}
        bank={bankAccess}
        storage={idbStorage}
      />

      {cloudOpen && (
        <CloudPanel
          cloud={cloud}
          storage={idbStorage}
          localProjects={projects}
          onClose={() => setCloudOpen(false)}
          onLocalChanged={refreshProjects}
        />
      )}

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
