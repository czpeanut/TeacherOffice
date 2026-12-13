import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type {
  Board,
  ChapterDoc,
  LessonRecordingMeta,
  DocumentStyleTheme,
  PageSetup,
  ProjectMeta,
  StorageAdapter,
} from '@lectern/model';
import {
  LessonRecordingDataSchema,
  isExamLayout,
  isTwoColumnLayout,
  lessonAssetNames,
  type LayoutPreset,
} from '@lectern/model';
import {
  HandoutEditor,
  type EditionMode,
  type Editor,
  type QuestionPickerOpenRequest,
} from '@lectern/editor';
import { BoardWorkspace, type SavedLessonRecording } from '@lectern/board';
import { SolidStudio } from '@lectern/solid';
import { renderProjectToPrintHtml, type PrintEdition } from '@lectern/print';
import {
  buildConceptHandoutContent,
  CURRICULUM_CONCEPTS,
  extractPlainText,
  fetchTextbookIndex,
  fetchTextbookModule,
  generateSlidesFromChapter,
  describeWordImportReport,
  importWordFileWithReport,
  inspectChapterSlideStats,
  modularTextbookToChapterContent,
  PROJECT_TEMPLATES,
  QuestionBankStore,
  SUBJECT_PACK_SNIPPETS,
  type SchoolStage,
  type TextbookIndex,
} from '@lectern/packs';
import { Badge, Button, Card, RollingTriangleLoader } from '@lectern/ui';
import { PrintPreviewModal } from './PrintPreviewModal';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Bookmark,
  Library,
  Box,
  Download,
  FileUp,
  Merge,
  Plus,
  Presentation,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';
import { SUBJECT_LABELS } from '../labels.js';
import { QuestionBankPanel } from './QuestionBankPanel.js';
import type { BankAccess } from '../cloud/bankSource.js';
import { ScopedQuestionPickerDrawer } from './ScopedQuestionPickerDrawer.js';
import { usePracticeHistory } from '../practice/usePracticeHistory.js';

interface WorkspaceViewProps {
  project: ProjectMeta;
  storage: StorageAdapter;
  onBack: () => void;
  onExportZip: (project: ProjectMeta) => Promise<void>;
  /** 歷屆段考題庫（雲端，需登入） */
  bank?: BankAccess;
}

type WorkspaceTab = 'editor' | 'board' | 'solid' | 'bank';

export function WorkspaceView({
  project: initialProject,
  storage,
  onBack,
  bank,
  onExportZip,
}: WorkspaceViewProps) {
  const [project, setProject] = useState<ProjectMeta>(initialProject);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('editor');
  const [activeChapterId, setActiveChapterId] = useState<string>(
    initialProject.chapters[0]?.id ?? 'ch-1',
  );
  const [chapter, setChapter] = useState<ChapterDoc | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [edition, setEdition] = useState<EditionMode>('teacher');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');

  // Right-side scoped question picker state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerReq, setPickerReq] = useState<QuestionPickerOpenRequest>({
    defaultAs: 'exercise',
  });

  // Print preview modal state
  const [printOpen, setPrintOpen] = useState(false);
  const [printEdition, setPrintEdition] = useState<PrintEdition>('student');
  const [printHtml, setPrintHtml] = useState('');
  const [printChapters, setPrintChapters] = useState<ChapterDoc[]>([]);

  // One-click slide generation options modal state
  const [slideGenOpen, setSlideGenOpen] = useState(false);
  const [includeConceptContent, setIncludeConceptContent] = useState(false);
  const [includeExercises, setIncludeExercises] = useState(false);
  const [revealSolutionSteps, setRevealSolutionSteps] = useState(true);

  // Curriculum concept selector state
  const [conceptStage, setConceptStage] = useState<'all' | SchoolStage>('all');
  const [conceptSubject, setConceptSubject] = useState<string>('all');
  const [selectedConceptId, setSelectedConceptId] = useState('');
  const [textbookIndex, setTextbookIndex] = useState<TextbookIndex | null>(null);
  const [loadingModule, setLoadingModule] = useState(false);

  useEffect(() => {
    fetchTextbookIndex()
      .then((idx) => setTextbookIndex(idx))
      .catch(() => {
        // Fallback to built-in CURRICULUM_CONCEPTS if offline/unavailable
      });
  }, []);

  // Question Bank store (for saving blocks from editor)
  const bankStore = useMemo(() => new QuestionBankStore(), []);

  const editorRef = useRef<Editor | null>(null);
  const docxInputRef = useRef<HTMLInputElement>(null);

  // Load active chapter
  useEffect(() => {
    let cancelled = false;
    async function loadCh() {
      const doc = await storage.loadChapter(project.id, activeChapterId);
      if (!cancelled) setChapter(doc);
    }
    loadCh();
    return () => {
      cancelled = true;
    };
  }, [project.id, activeChapterId, storage]);

  // Load first board
  useEffect(() => {
    let cancelled = false;
    async function loadB() {
      const firstBoardId = project.boards[0]?.id;
      if (!firstBoardId) return;
      const b = await storage.loadBoard(project.id, firstBoardId);
      if (!cancelled) setBoard(b);
    }
    loadB();
    return () => {
      cancelled = true;
    };
  }, [project.id, project.boards, storage]);

  const handleChapterChange = useCallback(
    async (docJson: Record<string, unknown>) => {
      if (!chapter) return;
      setSaveStatus('saving');
      const nextChapter: ChapterDoc = {
        ...chapter,
        content: (docJson.content as ChapterDoc['content']) ?? [],
      };
      setChapter(nextChapter);
      await storage.saveChapter(project.id, nextChapter);
      setSaveStatus('saved');
    },
    [chapter, project.id, storage],
  );

  const handleBoardChange = useCallback(
    async (updated: Board) => {
      setSaveStatus('saving');
      setBoard(updated);
      await storage.saveBoard(project.id, updated);
      setSaveStatus('saved');
    },
    [project.id, storage],
  );

  // 板書錄音：事件 JSON 與聲音分開存成專案資產，清單記在 project.recordings
  const projectRef = useRef(project);
  projectRef.current = project;

  const handleSaveLessonRecording = async (rec: SavedLessonRecording) => {
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const names = lessonAssetNames(id, rec.audio ? rec.audioMime : undefined);
    const json = new TextEncoder().encode(JSON.stringify(rec.data));
    await storage.saveAsset(project.id, names.dataAsset, json);
    let audioBytes = 0;
    if (rec.audio && names.audioAsset) {
      const bytes = new Uint8Array(await rec.audio.arrayBuffer());
      audioBytes = bytes.byteLength;
      await storage.saveAsset(project.id, names.audioAsset, bytes);
    }
    const meta: LessonRecordingMeta = {
      id,
      boardId: rec.data.boardId,
      title: rec.title,
      createdAt: new Date().toISOString(),
      durationMs: rec.data.durationMs,
      dataAsset: names.dataAsset,
      audioAsset: rec.audio ? names.audioAsset : undefined,
      audioMime: rec.audio ? rec.audioMime : undefined,
      sizeBytes: json.byteLength + audioBytes,
    };
    const current = projectRef.current;
    const updated = await storage.saveProjectMeta({ ...current, recordings: [meta, ...current.recordings] });
    projectRef.current = updated;
    setProject(updated);
  };

  const handleLoadLessonRecording = async (meta: LessonRecordingMeta) => {
    const raw = await storage.loadAsset(project.id, meta.dataAsset);
    if (!raw) throw new Error('找不到板書錄音資料');
    const data = LessonRecordingDataSchema.parse(JSON.parse(new TextDecoder().decode(raw)));
    let audio: Blob | null = null;
    if (meta.audioAsset) {
      const bytes = await storage.loadAsset(project.id, meta.audioAsset);
      if (bytes) audio = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: meta.audioMime ?? 'audio/mp4' });
    }
    return { data, audio };
  };

  const handleDeleteLessonRecording = async (meta: LessonRecordingMeta) => {
    await storage.deleteAsset(project.id, meta.dataAsset);
    if (meta.audioAsset) await storage.deleteAsset(project.id, meta.audioAsset);
    const current = projectRef.current;
    const updated = await storage.saveProjectMeta({
      ...current,
      recordings: current.recordings.filter((r) => r.id !== meta.id),
    });
    projectRef.current = updated;
    setProject(updated);
  };

  const handleAddChapter = async () => {
    const newId = `ch-${Date.now().toString(36)}`;
    const newTitle = `第 ${project.chapters.length + 1} 章`;
    const newDoc: ChapterDoc = {
      schemaVersion: 1,
      id: newId,
      title: newTitle,
      type: 'doc',
      content: [
        { type: 'section', attrs: { level: 1, numbered: true }, content: [{ type: 'text', text: newTitle }] },
        { type: 'paragraph', content: [{ type: 'text', text: '' }] },
      ],
    };
    await storage.saveChapter(project.id, newDoc);
    const updatedMeta = await storage.saveProjectMeta({
      ...project,
      chapters: [...project.chapters, { id: newId, title: newTitle }],
    });
    setProject(updatedMeta);
    setActiveChapterId(newId);
  };

  const handleRenameChapter = async (chId: string) => {
    const current = project.chapters.find((c) => c.id === chId);
    const nextTitle = window.prompt('重新命名章節', current?.title ?? '');
    if (!nextTitle?.trim()) return;
    const updatedMeta = await storage.saveProjectMeta({
      ...project,
      chapters: project.chapters.map((c) =>
        c.id === chId ? { ...c, title: nextTitle.trim() } : c,
      ),
    });
    setProject(updatedMeta);
    if (chapter && chapter.id === chId) {
      const nextDoc = { ...chapter, title: nextTitle.trim() };
      setChapter(nextDoc);
      await storage.saveChapter(project.id, nextDoc);
    }
  };

  const handleMoveChapter = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= project.chapters.length) return;
    const nextList = [...project.chapters];
    const [moved] = nextList.splice(idx, 1);
    nextList.splice(target, 0, moved);
    const updatedMeta = await storage.saveProjectMeta({ ...project, chapters: nextList });
    setProject(updatedMeta);
  };

  const handleSplitChapter = async (beforeContent: unknown[], afterContent: unknown[]) => {
    if (!chapter) return;
    const beforeDoc: ChapterDoc = {
      ...chapter,
      content: beforeContent as ChapterDoc['content'],
    };
    await storage.saveChapter(project.id, beforeDoc);
    setChapter(beforeDoc);

    const newId = `ch-${Date.now().toString(36)}`;
    const newTitle = `${chapter.title} (續)`;
    const afterDoc: ChapterDoc = {
      schemaVersion: 1,
      id: newId,
      title: newTitle,
      type: 'doc',
      content: afterContent as ChapterDoc['content'],
    };
    await storage.saveChapter(project.id, afterDoc);

    const idx = project.chapters.findIndex((c) => c.id === chapter.id);
    const nextChapters = [...project.chapters];
    nextChapters.splice(idx + 1, 0, { id: newId, title: newTitle });
    const updatedMeta = await storage.saveProjectMeta({ ...project, chapters: nextChapters });
    setProject(updatedMeta);
    setActiveChapterId(newId);
  };

  const handleMergeWithNext = async () => {
    const idx = project.chapters.findIndex((c) => c.id === activeChapterId);
    if (idx === -1 || idx >= project.chapters.length - 1 || !chapter) return;
    const nextMeta = project.chapters[idx + 1];
    const nextDoc = await storage.loadChapter(project.id, nextMeta.id);
    if (!nextDoc) return;

    const merged: ChapterDoc = {
      ...chapter,
      content: [...chapter.content, ...nextDoc.content],
    };
    await storage.saveChapter(project.id, merged);
    await storage.deleteChapter(project.id, nextMeta.id);
    const updatedMeta = await storage.saveProjectMeta({
      ...project,
      chapters: project.chapters.filter((c) => c.id !== nextMeta.id),
    });
    setProject(updatedMeta);
    setChapter(merged);
  };

  const handleGenerateSlides = () => {
    if (!chapter) return;
    setSlideGenOpen(true);
  };

  const handleConfirmGenerateSlides = async () => {
    if (!chapter) return;
    const generated = generateSlidesFromChapter(chapter, {
      includeConceptContent,
      includeExercises,
      revealSolutionSteps,
    });
    await storage.saveBoard(project.id, generated);
    const updatedMeta = await storage.saveProjectMeta({
      ...project,
      boards: [
        { id: generated.id, title: generated.title },
        ...project.boards.filter((b) => b.id !== generated.id),
      ],
    });
    setProject(updatedMeta);
    setBoard(generated);
    setSlideGenOpen(false);
    setActiveTab('board');
  };

  const handleSendBlockToBoard = async (nodeJson: Record<string, unknown>, label: string) => {
    if (!board) return;
    const plain = extractPlainText(nodeJson as Parameters<typeof extractPlainText>[0]);
    const newPage = {
      id: `page-${Date.now().toString(36)}`,
      layout: 'blank' as const,
      notes: `來自講義：${label}`,
      infinite: false,
      background: { type: 'blank' as const },
      objects: [
        {
          id: `handout-${Date.now().toString(36)}`,
          kind: 'text' as const,
          x: 60,
          y: 50,
          width: 840,
          rotation: 0,
          data: { text: `${label}：${plain}`, fontSize: 22 },
        },
      ],
      steps: [],
    };
    const updatedBoard: Board = {
      ...board,
      pages: [...board.pages, newPage],
    };
    await handleBoardChange(updatedBoard);
    setActiveTab('board');
  };

  const handleSaveToBank = async (nodeJson: Record<string, unknown>) => {
    const plain = extractPlainText(nodeJson as Parameters<typeof extractPlainText>[0]);
    await bankStore.addItem({
      title: plain.slice(0, 60) || '未命名題目',
      subject: project.subject,
      tags: [SUBJECT_LABELS[project.subject]],
      nodeJson,
    });
    window.alert('已收入個人題庫！');
  };

  const handleInsertSolidSvg = async (svgMarkup: string, caption: string) => {
    if (editorRef.current) {
      editorRef.current
        .chain()
        .focus()
        .insertContent({
          type: 'figure',
          attrs: { kind: 'solidSnapshot', svgMarkup, caption },
        })
        .run();
      setActiveTab('editor');
    } else if (chapter) {
      const next: ChapterDoc = {
        ...chapter,
        content: [
          ...chapter.content,
          {
            type: 'figure',
            attrs: { kind: 'solidSnapshot', caption, widthPercent: 60 },
          },
        ],
      };
      await storage.saveChapter(project.id, next);
      setChapter(next);
      setActiveTab('editor');
    }
  };

  const handleImportDocx = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const { doc, report } = await importWordFileWithReport(buf, file.name);
      await storage.saveChapter(project.id, doc);
      const updatedMeta = await storage.saveProjectMeta({
        ...project,
        chapters: [...project.chapters, { id: doc.id, title: doc.title }],
      });
      setProject(updatedMeta);
      setActiveChapterId(doc.id);
      const notice = describeWordImportReport(report);
      if (notice) window.alert(notice);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '匯入 Word 檔失敗');
    } finally {
      e.target.value = '';
    }
  };

  const openPrintPreview = async (ed: PrintEdition = printEdition) => {
    const allChapters: ChapterDoc[] = [];
    for (const c of project.chapters) {
      const doc = await storage.loadChapter(project.id, c.id);
      if (doc) allChapters.push(doc);
    }
    const html = renderProjectToPrintHtml(project, allChapters, {
      edition: ed,
      layout: project.layout,
      theme: project.styleTheme ?? 'buxiban',
    });
    setPrintEdition(ed);
    setPrintChapters(allChapters);
    setPrintHtml(html);
    setPrintOpen(true);
  };

  const examLayout = isExamLayout(project.layout);
  const twoColumnLayout = isTwoColumnLayout(project.layout);
  const handleTwoColumnsChange = async (twoColumns: boolean) => {
    const nextLayout: LayoutPreset = twoColumns
      ? project.pageSetup.paperSize === 'B4'
        ? 'exam-b4'
        : 'exam-a4'
      : examLayout
        ? 'exam-single'
        : 'handout';
    if (nextLayout === project.layout) return;
    const updated = await storage.saveProjectMeta({ ...project, layout: nextLayout });
    setProject(updated);
  };

  const handlePageSetupChange = async (pageSetup: PageSetup) => {
    // B4 exams are always printed landscape with two columns; switching paper keeps layout in sync.
    let nextSetup = pageSetup;
    let layout = project.layout;
    if (pageSetup.paperSize === 'B4' && project.pageSetup.paperSize !== 'B4' && twoColumnLayout) {
      nextSetup = { ...pageSetup, orientation: 'landscape' };
    }
    if (twoColumnLayout) layout = nextSetup.paperSize === 'B4' ? 'exam-b4' : 'exam-a4';
    const updated = await storage.saveProjectMeta({ ...project, pageSetup: nextSetup, layout });
    setProject(updated);
  };

  const handleStyleThemeChange = async (nextTheme: DocumentStyleTheme) => {
    const updated = await storage.saveProjectMeta({ ...project, styleTheme: nextTheme });
    setProject(updated);
  };

  const activePackSnippets = useMemo(() => {
    const common = SUBJECT_PACK_SNIPPETS.filter((s) => s.pack === 'common');
    const subjectSpecific =
      project.enabledPacks.length > 0
        ? SUBJECT_PACK_SNIPPETS.filter(
            (s) => s.pack !== 'common' && project.enabledPacks.includes(s.pack),
          )
        : SUBJECT_PACK_SNIPPETS.filter((s) => s.pack !== 'common');
    return [...common, ...(subjectSpecific.length > 0 ? subjectSpecific : SUBJECT_PACK_SNIPPETS.filter((s) => s.pack !== 'common'))];
  }, [project.enabledPacks]);

  const handleApplyTemplate = async (templateId: string) => {
    if (!chapter) return;
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const nextContent = tpl.buildChapterContent(chapter.title);
    const nextChapter: ChapterDoc = {
      ...chapter,
      content: nextContent,
    };
    await storage.saveChapter(project.id, nextChapter);
    setChapter(nextChapter);
    if (editorRef.current) {
      editorRef.current.commands.setContent({ type: 'doc', content: nextContent }, false);
    }
  };

  const modularItems = useMemo(() => {
    if (!textbookIndex) return [];
    const mapSubjectGroup = (sub: string) => {
      if (sub === 'chinese' || sub === 'english' || sub === 'math') return sub;
      if (
        sub === 'science' ||
        sub === 'biology' ||
        sub === 'physics' ||
        sub === 'chemistry' ||
        sub === 'earth_science'
      ) {
        return 'science';
      }
      return 'social';
    };

    const items: Array<{
      id: string;
      stage: SchoolStage;
      gradeLabel: string;
      subjectGroup: string;
      subjectName: string;
      label: string;
      modulePath: string;
    }> = [];

    for (const g of textbookIndex.grades) {
      const stage: SchoolStage = g.stage === 'junior_high' ? 'junior' : 'senior';
      const gradeLabel = `國${g.grade === 7 ? '七' : g.grade === 8 ? '八' : g.grade === 9 ? '九' : g.grade === 10 ? '高一' : g.grade === 11 ? '高二' : '高三'}`.replace(
        /^國高/,
        '高',
      );
      for (const sub of g.subjects) {
        const subjectGroup = mapSubjectGroup(sub.subject);
        for (const u of sub.units) {
          for (const sec of u.sections) {
            items.push({
              id: sec.id,
              stage,
              gradeLabel,
              subjectGroup,
              subjectName: sub.subject_name,
              label: `【${gradeLabel}・${sub.subject_name}】${sec.section_code} ${sec.section_title}`,
              modulePath: sec.module_path,
            });
            for (const ext of sec.extensions ?? []) {
              if (items.some((it) => it.id === ext.id)) continue;
              items.push({
                id: ext.id,
                stage,
                gradeLabel,
                subjectGroup,
                subjectName: sub.subject_name,
                label: `【課外補充・${sub.subject_name}】${ext.title.replace(/^【課外補充】\s*/, '')}`,
                modulePath: ext.module_path,
              });
            }
          }
        }
      }
    }
    for (const ext of textbookIndex.extensions ?? []) {
      items.push({
        id: ext.id,
        stage: 'senior',
        gradeLabel: '課外補充',
        subjectGroup: 'math',
        subjectName: '補充教材',
        label: `【課外補充】${ext.title || ext.id}`,
        modulePath: ext.module_path,
      });
    }
    return items;
  }, [textbookIndex]);

  const filteredModularItems = useMemo(() => {
    return modularItems.filter((item) => {
      if (conceptStage !== 'all' && item.stage !== conceptStage) return false;
      if (conceptSubject !== 'all' && item.subjectGroup !== conceptSubject) return false;
      return true;
    });
  }, [modularItems, conceptStage, conceptSubject]);

  const filteredConcepts = useMemo(() => {
    return CURRICULUM_CONCEPTS.filter((c) => {
      if (conceptStage !== 'all' && c.stage !== conceptStage) return false;
      if (conceptSubject !== 'all' && c.subject !== conceptSubject) return false;
      return true;
    });
  }, [conceptStage, conceptSubject]);

  const handleSelectConcept = async (
    conceptId: string,
    mode: 'replace' | 'insert' = 'replace',
  ) => {
    setSelectedConceptId(conceptId);
    if (!chapter) return;

    const modItem = modularItems.find((m) => m.id === conceptId);
    if (modItem) {
      setLoadingModule(true);
      try {
        const mod = await fetchTextbookModule(modItem.modulePath);
        const nextContent = modularTextbookToChapterContent(mod, undefined, {
          basicExercisesOnly: true,
        });
        if (mode === 'insert' && editorRef.current) {
          editorRef.current.chain().focus().insertContent(nextContent).run();
          if (!project.selectedSectionIds?.includes(conceptId)) {
            const updatedMeta = await storage.saveProjectMeta({
              ...project,
              selectedSectionIds: [...(project.selectedSectionIds ?? []), conceptId],
            });
            setProject(updatedMeta);
          }
          return;
        }
        const nextChapter: ChapterDoc = {
          ...chapter,
          title: `${modItem.gradeLabel}｜${mod.meta.section_title}`,
          content: nextContent,
        };
        await storage.saveChapter(project.id, nextChapter);
        const updatedMeta = await storage.saveProjectMeta({
          ...project,
          selectedSectionIds: [conceptId],
          grade: mod.meta.grade,
          stage: mod.meta.stage,
        });
        setProject(updatedMeta);
        setChapter(nextChapter);
        if (editorRef.current) {
          editorRef.current.commands.setContent({ type: 'doc', content: nextContent }, false);
        }
        return;
      } finally {
        setLoadingModule(false);
      }
    }

    const concept = CURRICULUM_CONCEPTS.find((c) => c.id === conceptId);
    if (!concept) return;
    const nextContent = buildConceptHandoutContent(concept);
    if (mode === 'insert' && editorRef.current) {
      editorRef.current.chain().focus().insertContent(nextContent).run();
      return;
    }
    const nextChapter: ChapterDoc = {
      ...chapter,
      title: `${concept.gradeLabel}｜${concept.conceptTitle}`,
      content: nextContent,
    };
    await storage.saveChapter(project.id, nextChapter);
    setChapter(nextChapter);
    if (editorRef.current) {
      editorRef.current.commands.setContent({ type: 'doc', content: nextContent }, false);
    }
  };

  const editorLeftSidebar = (
    <>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            章節目錄 ({project.chapters.length})
          </h2>
          <div className="flex items-center gap-1.5">
            <input
              ref={docxInputRef}
              type="file"
              accept=".docx,.doc"
              onChange={handleImportDocx}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => docxInputRef.current?.click()}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
              title="匯入 Word (.docx / .doc)"
            >
              <FileUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleAddChapter}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
              title="新增章節"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-1">
          {project.chapters.map((ch, idx) => (
            <div
              key={ch.id}
              onClick={() => setActiveChapterId(ch.id)}
              onDoubleClick={() => handleRenameChapter(ch.id)}
              className={`group flex items-center justify-between rounded-md px-3 py-2 text-sm cursor-pointer ${
                ch.id === activeChapterId
                  ? 'bg-indigo-50 font-semibold text-indigo-800 border border-indigo-200'
                  : 'text-slate-700 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <span className="truncate">{ch.title}</span>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleMoveChapter(idx, -1);
                  }}
                  className="rounded p-1 hover:bg-white cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleMoveChapter(idx, 1);
                  }}
                  className="rounded p-1 hover:bg-white cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {project.chapters.length > 1 && (
          <button
            type="button"
            onClick={handleMergeWithNext}
            className="mt-2 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Merge className="h-3.5 w-3.5" /> 與下一章合併
          </button>
        )}
      </div>

      <div className="border-t border-slate-200 pt-3">
        <div className="mb-2 space-y-1.5">
          <h2 className="whitespace-nowrap text-xs font-bold uppercase tracking-wide text-slate-500">
            國高中章節觀念講義
          </h2>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'junior', label: '國中' },
                { id: 'senior', label: '高中' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setConceptStage(s.id)}
                className={`whitespace-nowrap px-1.5 py-1 text-center text-[11px] font-medium cursor-pointer ${
                  conceptStage === s.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mb-1.5 grid grid-cols-3 gap-1">
          {(
            [
              { id: 'all', label: '全科' },
              { id: 'chinese', label: '國文' },
              { id: 'english', label: '英文' },
              { id: 'math', label: '數學' },
              { id: 'science', label: '自然' },
              { id: 'social', label: '社會' },
            ] as const
          ).map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setConceptSubject(sub.id)}
              className={`whitespace-nowrap px-1.5 py-1 text-center text-[11px] font-medium cursor-pointer ${
                conceptSubject === sub.id
                  ? 'bg-indigo-700 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {sub.label}
            </button>
          ))}
        </div>
        <select
          value={selectedConceptId}
          disabled={loadingModule}
          onChange={(e) => {
            if (e.target.value) {
              handleSelectConcept(e.target.value, 'replace');
            }
          }}
          className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800 disabled:opacity-60"
        >
          <option value="" disabled>
            {loadingModule
              ? '載入模組講義中…'
              : modularItems.length > 0
                ? `選擇單元模組（共 ${filteredModularItems.length} 單元）…`
                : '選擇章節觀念（自動生成基礎講義）…'}
          </option>
          {modularItems.length > 0
            ? filteredModularItems.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))
            : filteredConcepts.map((c) => (
                <option key={c.id} value={c.id}>
                  【{c.gradeLabel}・{c.subjectLabel}】{c.chapter} — {c.conceptTitle}
                </option>
              ))}
        </select>
        {selectedConceptId && (
          <button
            type="button"
            onClick={() => handleSelectConcept(selectedConceptId, 'insert')}
            className="mt-1.5 inline-flex h-7 w-full items-center justify-center rounded border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            ＋ 追加插入此觀念講義到游標處
          </button>
        )}
      </div>

      <div className="border-t border-slate-200 pt-3">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
          載入範例範本
        </h2>
        <select
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              handleApplyTemplate(e.target.value);
              e.target.value = '';
            }
          }}
          className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
        >
          <option value="" disabled>
            選擇套用真實範例…
          </option>
          {PROJECT_TEMPLATES.filter((t) => t.id !== 'blank').map((tpl) => (
            <option key={tpl.id} value={tpl.id}>
              {tpl.name}
            </option>
          ))}
        </select>
      </div>

      <div className="border-t border-slate-200 pt-3">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
          學科積木快捷
        </h2>
        <div className="space-y-1.5">
          {activePackSnippets.map((snip) => (
            <button
              key={snip.id}
              type="button"
              onClick={() => editorRef.current?.chain().focus().insertContent(snip.node).run()}
              className="w-full border border-slate-300 bg-white p-2.5 text-left hover:border-indigo-600 hover:bg-indigo-50 cursor-pointer"
            >
              <div className="text-sm font-semibold text-slate-800">{snip.label}</div>
              <div className="text-xs text-slate-500">{snip.desc}</div>
            </button>
          ))}
        </div>
      </div>
    </>
  );

  const existingNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const block of chapter?.content ?? []) {
      const id = (block as { attrs?: { id?: string } }).attrs?.id;
      if (id) ids.add(id);
    }
    return ids;
  }, [chapter]);

  const handleInsertScopedNodes = useCallback(
    (nodes: Array<Record<string, unknown>>) => {
      if (nodes.length === 0) return;
      const ed = editorRef.current;
      if (ed) {
        let insertPos = ed.state.doc.content.size;
        if (pickerReq.afterBlockId) {
          ed.state.doc.forEach((child, offset) => {
            if (child.attrs?.id === pickerReq.afterBlockId) {
              insertPos = offset + child.nodeSize;
            }
          });
        } else if (typeof pickerReq.afterPos === 'number') {
          insertPos = Math.max(0, Math.min(pickerReq.afterPos, ed.state.doc.content.size));
        }

        ed.chain().focus().insertContentAt(insertPos, nodes).run();
        const lastNode = nodes[nodes.length - 1];
        const lastId = (lastNode?.attrs as { id?: string } | undefined)?.id;
        setPickerReq((prev) => ({
          defaultAs: prev.defaultAs ?? 'exercise',
          afterBlockId: lastId || prev.afterBlockId,
          afterPos: undefined,
        }));
        return;
      }

      if (chapter) {
        const nextChapter: ChapterDoc = {
          ...chapter,
          content: [...chapter.content, ...(nodes as ChapterDoc['content'])],
        };
        setChapter(nextChapter);
        void storage.saveChapter(project.id, nextChapter);
      }
    },
    [pickerReq, chapter, project.id, storage],
  );

  const handleUpdateSelectedSections = useCallback(
    async (sectionIds: string[]) => {
      const updated = await storage.saveProjectMeta({
        ...project,
        selectedSectionIds: sectionIds,
      });
      setProject(updated);
    },
    [project, storage],
  );

  const handleUpdateAudience = useCallback(
    async (audience: string) => {
      const { audience: _old, ...rest } = project;
      void _old;
      const updated = await storage.saveProjectMeta(audience ? { ...rest, audience } : rest);
      setProject(updated);
    },
    [project, storage],
  );

  const handleUpdateBankUnits = useCallback(
    async (bankUnitIds: string[]) => {
      const updated = await storage.saveProjectMeta({ ...project, bankUnitIds });
      setProject(updated);
    },
    [project, storage],
  );

  const practice = usePracticeHistory(storage, pickerOpen ? project.audience : undefined, project.id);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100">
      {/* Full-width Flat App Title Bar (Fixed at top) */}
      <header className="shrink-0 bg-slate-900 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1 lg:gap-2 px-2.5 sm:px-3 py-1">
          <div className="flex items-center justify-between gap-2 min-w-0 lg:flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onBack}
                title="返回講義列表"
                className="inline-flex h-7 sm:h-8 shrink-0 items-center gap-1 border border-slate-700 bg-slate-800 px-2 sm:px-2.5 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">返回列表</span>
              </button>
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="text-xs sm:text-sm font-bold text-white truncate max-w-[180px] xl:max-w-[280px]">{project.name}</h1>
                <span className="shrink-0 whitespace-nowrap">
                  <Badge tone="indigo">{SUBJECT_LABELS[project.subject]}</Badge>
                </span>
                <span className="hidden xl:inline text-[11px] text-slate-400 shrink-0 whitespace-nowrap">
                  {saveStatus === 'saving' ? '儲存中…' : '已儲存'}
                </span>
              </div>
            </div>

            {/* Compact Actions on Mobile (shown inline on top row < lg) */}
            <div className="flex lg:hidden items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleGenerateSlides}
                title="一鍵轉簡報"
                className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-800 px-2 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
                <span className="hidden sm:inline">轉簡報</span>
              </button>
              <button
                type="button"
                onClick={() => openPrintPreview('student')}
                title="列印／PDF"
                className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-800 px-2 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">列印</span>
              </button>
              <button
                type="button"
                onClick={() => onExportZip(project)}
                title="匯出 .lectern"
                className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-800 px-2 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 4 Main Mode Tabs */}
          <div className="flex items-center gap-0.5 border border-slate-700 bg-slate-800 p-0.5 overflow-x-auto whitespace-nowrap shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`flex h-7 shrink-0 items-center gap-1 px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'editor' ? 'bg-indigo-700 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" /> 講義編排
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('board')}
              className={`flex h-7 shrink-0 items-center gap-1 px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'board' ? 'bg-indigo-700 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Presentation className="h-3.5 w-3.5" /> 白板簡報
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('solid')}
              className={`flex h-7 shrink-0 items-center gap-1 px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'solid' ? 'bg-indigo-700 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Box className="h-3.5 w-3.5" /> 3D 立體
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('editor');
                setPickerReq({ defaultAs: 'exercise' });
                setPickerOpen(true);
              }}
              className={`flex h-7 shrink-0 items-center gap-1 px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'editor' && pickerOpen ? 'bg-indigo-700 text-white' : 'text-slate-300 hover:text-white'
              }`}
              data-top-bank-picker=""
            >
              <Bookmark className="h-3.5 w-3.5" /> 題庫抽題
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bank')}
              className={`flex h-7 shrink-0 items-center gap-1 px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'bank' ? 'bg-indigo-700 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Library className="h-3.5 w-3.5" /> 個人題庫
            </button>
          </div>

          {/* Desktop Right Actions */}
          <div className="hidden lg:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleGenerateSlides}
              className="inline-flex h-8 items-center gap-1 border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
              一鍵轉簡報
            </button>
            <button
              type="button"
              onClick={() => openPrintPreview('student')}
              className="inline-flex h-8 items-center gap-1 border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              列印／PDF
            </button>
            <button
              type="button"
              onClick={() => onExportZip(project)}
              className="inline-flex h-8 items-center gap-1 border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              匯出
            </button>
          </div>
        </div>
        <div className="h-0.5 w-full lectern-gradient-bar" />
      </header>

      {/* Main Content */}
      <main className="flex flex-1 flex-col min-h-0">
        {activeTab === 'editor' &&
          (chapter ? (
            <HandoutEditor
              chapterId={chapter.id}
              initialContent={{ type: 'doc', content: chapter.content }}
              edition={edition}
              onEditionChange={setEdition}
              choiceStyle={project.choiceStyle}
              styleTheme={project.styleTheme ?? 'buxiban'}
              examMode={examLayout}
              onStyleThemeChange={handleStyleThemeChange}
              twoColumns={twoColumnLayout}
              onTwoColumnsChange={handleTwoColumnsChange}
              pageSetup={project.pageSetup}
              onPageSetupChange={handlePageSetupChange}
              footerLeft={project.authorCredit || project.name}
              onChange={handleChapterChange}
              onSplitChapter={handleSplitChapter}
              onSendToBoard={handleSendBlockToBoard}
              onSaveToBank={handleSaveToBank}
              onImportWordClick={() => docxInputRef.current?.click()}
              onPrintClick={() => openPrintPreview('student')}
              onEditorReady={(ed) => {
                editorRef.current = ed;
              }}
              onOpenQuestionPicker={(req) => {
                if (req) setPickerReq(req);
                setPickerOpen(true);
              }}
              questionPickerOpen={pickerOpen}
              leftSidebar={editorLeftSidebar}
              rightDrawer={
                pickerOpen ? (
                  <ScopedQuestionPickerDrawer
                    project={project}
                    defaultAs={pickerReq.defaultAs ?? 'exercise'}
                    existingNodeIds={existingNodeIds}
                    onInsertNodes={handleInsertScopedNodes}
                    onUpdateSelectedSections={handleUpdateSelectedSections}
                    onClose={() => setPickerOpen(false)}
                    bank={bank}
                    practice={practice.summary}
                    audienceOptions={practice.audiences}
                    onUpdateAudience={handleUpdateAudience}
                    onUpdateBankUnits={handleUpdateBankUnits}
                  />
                ) : undefined
              }
            />
          ) : (
            <div className="flex flex-1 items-center justify-center bg-white">
              <RollingTriangleLoader label="載入講義章節中…" />
            </div>
          ))}

        {activeTab === 'board' && (
          <div className="flex flex-1 flex-col min-h-0 overflow-hidden p-2 sm:p-3 lectern-enter">
            {board ? (
              <BoardWorkspace
                board={board}
                onChange={handleBoardChange}
                lessonRecordings={project.recordings.filter((r) => r.boardId === board.id)}
                onSaveLessonRecording={handleSaveLessonRecording}
                onLoadLessonRecording={handleLoadLessonRecording}
                onDeleteLessonRecording={handleDeleteLessonRecording}
                onExportNotesHtml={(b) => {
                  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${b.title}</title></head><body><h1>${b.title}</h1>${b.pages
                    .map(
                      (p, i) =>
                        `<section style="border:1px solid #cbd5e1;padding:12px;margin:12px 0;"><h3>第 ${
                          i + 1
                        } 頁</h3><p>${p.notes || '（無備忘錄）'}</p></section>`,
                    )
                    .join('')}</body></html>`;
                  setPrintHtml(html);
                  setPrintOpen(true);
                }}
              />
            ) : (
              <Card className="p-8 text-center">
                <RollingTriangleLoader compact label="載入教學白板中…" />
              </Card>
            )}
          </div>
        )}

        {activeTab === 'solid' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 lectern-enter">
            <div className="mx-auto w-full max-w-6xl">
              <SolidStudio onInsertSvgToHandout={handleInsertSolidSvg} />
            </div>
          </div>
        )}

        {activeTab === 'bank' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 lectern-enter">
            <div className="mx-auto w-full max-w-7xl">
              <QuestionBankPanel
                onInsertNodesToEditor={async (nodes) => {
                  if (!chapter) return;
                  const nextChapter: ChapterDoc = {
                    ...chapter,
                    content: [
                      ...chapter.content,
                      ...(nodes as ChapterDoc['content']),
                    ],
                  };
                  await storage.saveChapter(project.id, nextChapter);
                  setChapter(nextChapter);
                  setActiveTab('editor');
                }}
              />
            </div>
          </div>
        )}
      </main>

      {loadingModule && (
        <RollingTriangleLoader
          fullScreen
          label="正在載入並鋪排章節模組…"
          sublabel="自動排版觀念框、視覺圖表與例題詳解"
        />
      )}

      {/* Word-style Page-by-Page Print Preview Modal */}
      <PrintPreviewModal
        open={printOpen}
        html={printHtml}
        edition={printEdition}
        layout={project.layout}
        projectName={project.name}
        onChangeEdition={(ed) => openPrintPreview(ed)}
        onClose={() => setPrintOpen(false)}
        chapters={printChapters}
        pageSetup={project.pageSetup}
        twoColumns={twoColumnLayout}
        styleTheme={project.styleTheme ?? 'buxiban'}
        choiceStyle={project.choiceStyle}
        footerLeft={project.authorCredit || project.name}
      />

      {/* One-Click Slide Generation Options Modal */}
      {slideGenOpen && chapter && (() => {
        const stats = inspectChapterSlideStats(chapter);
        const estimatedSlides =
          1 +
          stats.conceptCount +
          stats.exampleCount +
          (includeExercises ? stats.exerciseCount : 0);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 lectern-enter">
            <div className="w-full max-w-md border-2 border-slate-900 bg-white shadow-[10px_10px_0px_#0f172a]">
              <div className="h-1.5 w-full lectern-gradient-bar" />
              <div className="flex items-center justify-between border-b border-slate-300 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-700" />
                  <h2 className="text-sm font-extrabold text-slate-950">一鍵轉簡報（依講義元件自動轉換）</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSlideGenOpen(false)}
                  className="border border-slate-300 p-1 text-slate-500 hover:border-slate-900 hover:text-slate-900 cursor-pointer"
                  aria-label="關閉"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3.5 p-4 text-sm">
                <div className="border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
                  <div className="font-bold text-slate-900">偵測到目前講義元件：</div>
                  <div className="flex flex-wrap gap-3 pt-0.5">
                    <span>觀念標題：<strong>{stats.conceptCount}</strong> 個</span>
                    <span>例題：<strong>{stats.exampleCount}</strong> 題</span>
                    <span className="text-slate-500">練習題：{stats.exerciseCount} 題</span>
                  </div>
                  <div className="text-[11px] text-indigo-700 font-semibold pt-1">
                    預設僅將「觀念標題」與「例題」轉成簡報（共約 {estimatedSlides} 頁，含封面；例題詳解自動放入講師備忘錄）。
                  </div>
                </div>

                <label className="flex items-start gap-2.5 border border-slate-300 bg-white p-3 hover:border-indigo-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeConceptContent}
                    onChange={(e) => setIncludeConceptContent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-indigo-700"
                  />
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      將「觀念內容」一併放入簡報
                    </div>
                    <div className="text-[11px] text-slate-500">
                      未勾選時僅保留觀念大標與空白板書區供上課講解；勾選則將觀念框內文一併帶入投影片。
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 border border-slate-300 bg-white p-3 hover:border-indigo-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeExercises}
                    onChange={(e) => setIncludeExercises(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-indigo-700"
                  />
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      一併納入隨堂練習題（共 {stats.exerciseCount} 題）
                    </div>
                    <div className="text-[11px] text-slate-500">
                      預設僅轉換例題，若需於白板帶練隨堂練習可勾選此項。
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 border border-slate-300 bg-white p-3 hover:border-indigo-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revealSolutionSteps}
                    onChange={(e) => setRevealSolutionSteps(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-indigo-700"
                  />
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      詳解逐行揭示
                    </div>
                    <div className="text-[11px] text-slate-500">
                      將詳解每一行（含多列公式的每一列）放入解題區，簡報時按下一步依序出現；取消則保留空白板書區。
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
                <Button type="button" variant="secondary" size="sm" onClick={() => setSlideGenOpen(false)}>
                  取消
                </Button>
                <Button type="button" size="sm" onClick={handleConfirmGenerateSlides}>
                  <Sparkles className="h-3.5 w-3.5" />
                  開始轉換簡報 →
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
