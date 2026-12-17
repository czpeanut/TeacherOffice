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
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  CreateProjectModal,
  type CreateHandoutSubmitPayload,
  type DocMode,
} from './components/CreateProjectModal.js';
import { AudienceManagerModal } from './components/AudienceManagerModal.js';
import { AiPromptPlannerBar } from './components/AiPromptPlannerBar.js';
import { WorkspaceView } from './components/WorkspaceView.js';
import { CloudPanel } from './cloud/CloudPanel.js';
import { useCloud } from './cloud/useCloud.js';
import { createBankSource, type BankAccess } from './cloud/bankSource.js';
import { addSavedAudience, listAudiences, loadPracticeSummary } from './practice/usePracticeHistory.js';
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
  const [selectedAudience, setSelectedAudience] = useState<string>(() => {
    try {
      return localStorage.getItem('pageout:selected-audience') ?? '';
    } catch {
      return '';
    }
  });
  const [audiences, setAudiences] = useState<string[]>([]);
  const [audienceManagerOpen, setAudienceManagerOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddName, setQuickAddName] = useState('');
  const [aiPlannerVisible, setAiPlannerVisible] = useState(false);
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

  const updateSelectedAudience = useCallback((next: string) => {
    setSelectedAudience(next);
    try {
      if (next) localStorage.setItem('pageout:selected-audience', next);
      else localStorage.removeItem('pageout:selected-audience');
    } catch {
      // ignore
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    const [list, audList] = await Promise.all([idbStorage.listProjects(), listAudiences(idbStorage)]);
    setProjects(list);
    setAudiences(audList);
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

  const handleCreateProject = async (payload: CreateHandoutSubmitPayload & { avoidPracticed?: boolean }) => {
    setErrorMsg(null);
    setCreateMode(null);
    setLayoutLoading(payload.manual ? `正在建立空白${payload.docMode === 'exam' ? '考卷' : '講義'}…` : payload.docMode === 'exam' ? '正在依所選範圍抽題組卷…' : '正在依所選範圍與樣式鋪排觀念與例題…');
    try {
      let practicedRefs: string[] = [];
      if (payload.avoidPracticed && payload.audience?.trim() && payload.bankUnitIds?.length) {
        const summary = await loadPracticeSummary(idbStorage, payload.audience.trim()).catch(() => null);
        if (summary) {
          practicedRefs = Array.from(summary.seen.keys()).map((r) => r.replace(/^oleqs:/, ''));
        }
      }
      const [textbookModules, bankModules] = await Promise.all([
        payload.selectedModulePaths.length > 0
          ? Promise.all(payload.selectedModulePaths.map((p) => fetchTextbookModule(p)))
          : Promise.resolve([]),
        payload.bankUnitIds?.length
          ? (async () => {
              const excluded = [
                ...practicedRefs,
                ...payload.bankUnitIds!.flatMap((id) =>
                  (payload.excludedTypesByModule?.[`oleqs-${id}`] ?? []).map((t) => `${id}::${t}`),
                ),
              ];
              const lvlCounts = payload.examLevelCounts;
              const activeLvls = (['basic', 'intermediate', 'advanced'] as const).filter(
                (lv) => (lvlCounts?.[lv] ?? 0) > 0,
              );
              if (lvlCounts && activeLvls.length > 0) {
                const totalLvl = activeLvls.reduce((s, lv) => s + (lvlCounts[lv] ?? 0), 0);
                const perLevelResults = await Promise.all(
                  activeLvls.map((lv) => {
                    const lvQuota = lvlCounts[lv] ?? 0;
                    const scaledCounts: Record<string, number> = {};
                    const rawCounts = payload.examTypeCounts ?? {};
                    const entries = Object.entries(rawCounts).filter(([, v]) => (v ?? 0) > 0);
                    if (entries.length === 0) {
                      scaledCounts.single_choice = lvQuota;
                    } else {
                      const totalTypes = entries.reduce((s, [, v]) => s + (v ?? 0), 0) || totalLvl;
                      let assigned = 0;
                      entries.forEach(([t, v], idx) => {
                        const c =
                          idx === entries.length - 1
                            ? Math.max(0, lvQuota - assigned)
                            : Math.round(((v ?? 0) / totalTypes) * lvQuota);
                        if (c > 0) scaledCounts[t] = c;
                        assigned += c;
                      });
                    }
                    return bankSource.pick({
                      unitIds: payload.bankUnitIds!,
                      levels: [lv],
                      typeCounts: scaledCounts,
                      excluded,
                    });
                  }),
                );
                const unitMap = new Map(perLevelResults.flatMap((r) => r.units.map((u) => [u.id, u])));
                const qMap = new Map(perLevelResults.flatMap((r) => r.questions.map((q) => [q.id, q])));
                return oleqsResultToModules({
                  units: Array.from(unitMap.values()),
                  questions: Array.from(qMap.values()),
                });
              }
              return bankSource
                .pick({
                  unitIds: payload.bankUnitIds!,
                  levels: payload.examLevels ?? ['basic'],
                  typeCounts: payload.examTypeCounts ?? {},
                  excluded,
                })
                .then((result) => oleqsResultToModules(result));
            })()
          : Promise.resolve([]),
        new Promise<void>((resolve) => setTimeout(resolve, payload.manual ? 200 : 550)),
      ]);
      const modules = [...textbookModules, ...bankModules];

      if (payload.audience?.trim()) {
        addSavedAudience(payload.audience.trim());
        updateSelectedAudience(payload.audience.trim());
      }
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
                levelCounts: payload.examLevelCounts,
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

        <section
          className="border border-slate-300 bg-white px-4 py-3"
          aria-label="施測對象設定"
          data-home-audience-bar=""
        >
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0 flex-none sm:flex-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800 shrink-0">
                <Users className="h-4 w-4 text-[#12766e]" />
                施測對象
              </span>
              <select
                aria-label="選擇施測對象"
                value={selectedAudience}
                onChange={(e) => updateSelectedAudience(e.target.value)}
                data-home-audience-select=""
                className="h-9 min-w-0 flex-1 sm:flex-initial sm:min-w-[190px] border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-900 focus:border-[#12766e] focus:outline-none"
              >
                <option value="">不選擇對象（不記錄班級）</option>
                {audiences.map((aud) => {
                  const count = projects.filter((p) => p.audience?.trim() === aud).length;
                  return (
                    <option key={aud} value={aud}>
                      {aud}
                      {count > 0 ? `（已出 ${count} 份）` : ''}
                    </option>
                  );
                })}
              </select>
              {selectedAudience && (
                <button
                  type="button"
                  onClick={() => updateSelectedAudience('')}
                  className="shrink-0 border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600 hover:border-slate-900 hover:text-slate-900 cursor-pointer"
                >
                  取消選取
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {quickAddOpen ? (
                <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                  <input
                    type="text"
                    autoFocus
                    value={quickAddName}
                    maxLength={40}
                    onChange={(e) => setQuickAddName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const trimmed = quickAddName.trim().slice(0, 40);
                        if (trimmed) {
                          const next = addSavedAudience(trimmed);
                          setAudiences((prev) => [...new Set([...prev, ...next])].sort((a, b) => a.localeCompare(b, 'zh-Hant')));
                          updateSelectedAudience(trimmed);
                        }
                        setQuickAddName('');
                        setQuickAddOpen(false);
                      } else if (e.key === 'Escape') {
                        setQuickAddName('');
                        setQuickAddOpen(false);
                      }
                    }}
                    placeholder="輸入班級名稱，如 801"
                    data-home-audience-add-input=""
                    className="h-9 min-w-0 flex-1 sm:w-40 sm:flex-none border border-slate-900 bg-white px-2.5 text-sm focus:outline-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!quickAddName.trim()}
                    onClick={() => {
                      const trimmed = quickAddName.trim().slice(0, 40);
                      if (trimmed) {
                        const next = addSavedAudience(trimmed);
                        setAudiences((prev) => [...new Set([...prev, ...next])].sort((a, b) => a.localeCompare(b, 'zh-Hant')));
                        updateSelectedAudience(trimmed);
                      }
                      setQuickAddName('');
                      setQuickAddOpen(false);
                    }}
                    data-home-audience-add-confirm=""
                  >
                    加入
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setQuickAddName('');
                      setQuickAddOpen(false);
                    }}
                  >
                    取消
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setQuickAddOpen(true)}
                  data-home-audience-add-open=""
                >
                  <Plus className="h-3.5 w-3.5" /> 新增對象
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setAudienceManagerOpen(true)}
                data-home-audience-manage=""
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> 管理對象
              </Button>
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {selectedAudience
              ? `接下來點擊「新增講義」或「新增考卷」將自動套用施測對象「${selectedAudience}」，出題時會提示此班級過去已練習過的題目。`
              : '目前未指定施測對象；可直接建立講義／考卷，或從左側選單選擇／新增班級。'}
          </p>
        </section>

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="新增">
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
          <button
            type="button"
            onClick={() => setAiPlannerVisible((v) => !v)}
            data-create-open="auto"
            aria-expanded={aiPlannerVisible}
            className={`group flex items-center gap-4 border-2 p-4 sm:p-5 text-left transition-all hover:shadow-[5px_5px_0px_#0f172a] cursor-pointer ${
              aiPlannerVisible
                ? 'border-[#12766e] bg-teal-50 text-slate-950 shadow-[4px_4px_0px_#12766e]'
                : 'border-[#12766e] bg-white text-slate-950'
            }`}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center border-2 border-[#12766e] bg-[#12766e]/10 text-[#12766e]">
              <Sparkles className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg sm:text-xl font-extrabold">全自動輸出</span>
              <span className="block text-xs sm:text-sm text-slate-500">輸入需求自動規劃講義或考卷</span>
            </span>
            <Plus
              className={`h-6 w-6 shrink-0 text-[#12766e] transition-transform ${
                aiPlannerVisible ? 'rotate-45' : 'group-hover:rotate-90'
              }`}
            />
          </button>
        </section>

        {aiPlannerVisible && (
          <AiPromptPlannerBar
            selectedAudience={selectedAudience}
            audiences={audiences}
            bank={bankAccess}
            getBackend={async () => (await loadCloud()).backend}
            onConfirmCreate={handleCreateProject}
            onClose={() => setAiPlannerVisible(false)}
          />
        )}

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
                        {proj.audience && <Badge tone="emerald">對象：{proj.audience}</Badge>}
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
        initialAudience={selectedAudience}
      />

      <AudienceManagerModal
        open={audienceManagerOpen}
        storage={idbStorage}
        selectedAudience={selectedAudience}
        onSelectAudience={updateSelectedAudience}
        onChanged={refreshProjects}
        onClose={() => setAudienceManagerOpen(false)}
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
