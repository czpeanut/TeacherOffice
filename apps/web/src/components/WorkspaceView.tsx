import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type {
  Board,
  ChapterDoc,
  DocumentStyleTheme,
  ProjectMeta,
  StorageAdapter,
} from '@lectern/model';
import { HandoutEditor, type EditionMode, type Editor } from '@lectern/editor';
import { BoardWorkspace } from '@lectern/board';
import { SolidStudio } from '@lectern/solid';
import { renderProjectToPrintHtml, type PrintEdition } from '@lectern/print';
import {
  buildConceptHandoutContent,
  CURRICULUM_CONCEPTS,
  extractPlainText,
  fetchTextbookIndex,
  fetchTextbookModule,
  generateSlidesFromChapter,
  importWordFileToChapterDoc,
  modularTextbookToChapterContent,
  PROJECT_TEMPLATES,
  QuestionBankStore,
  SUBJECT_PACK_SNIPPETS,
  type SchoolStage,
  type TextbookIndex,
} from '@lectern/packs';
import { Badge, Button, Card } from '@lectern/ui';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Bookmark,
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

interface WorkspaceViewProps {
  project: ProjectMeta;
  storage: StorageAdapter;
  onBack: () => void;
  onExportZip: (project: ProjectMeta) => Promise<void>;
}

type WorkspaceTab = 'editor' | 'board' | 'solid' | 'bank';

export function WorkspaceView({
  project: initialProject,
  storage,
  onBack,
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

  // Print preview modal state
  const [printOpen, setPrintOpen] = useState(false);
  const [printEdition, setPrintEdition] = useState<PrintEdition>('student');
  const [printHtml, setPrintHtml] = useState('');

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

  const handleGenerateSlides = async () => {
    if (!chapter) return;
    const generated = generateSlidesFromChapter(chapter);
    await storage.saveBoard(project.id, generated);
    const exists = project.boards.some((b) => b.id === generated.id);
    if (!exists) {
      const updatedMeta = await storage.saveProjectMeta({
        ...project,
        boards: [...project.boards, { id: generated.id, title: generated.title }],
      });
      setProject(updatedMeta);
    }
    setBoard(generated);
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
      const doc = await importWordFileToChapterDoc(buf, file.name);
      await storage.saveChapter(project.id, doc);
      const updatedMeta = await storage.saveProjectMeta({
        ...project,
        chapters: [...project.chapters, { id: doc.id, title: doc.title }],
      });
      setProject(updatedMeta);
      setActiveChapterId(doc.id);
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
    setPrintHtml(html);
    setPrintOpen(true);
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
        const nextContent = modularTextbookToChapterContent(mod);
        if (mode === 'insert' && editorRef.current) {
          editorRef.current.chain().focus().insertContent(nextContent).run();
          return;
        }
        const nextChapter: ChapterDoc = {
          ...chapter,
          title: `${modItem.gradeLabel}｜${mod.meta.section_title}`,
          content: nextContent,
        };
        await storage.saveChapter(project.id, nextChapter);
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
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            國高中章節觀念講義
          </h2>
          <div className="flex items-center gap-1">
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
                className={`rounded px-1.5 py-0.5 text-[11px] font-medium cursor-pointer ${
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
        <div className="mb-1.5 flex flex-wrap gap-1">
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
              className={`rounded px-1.5 py-0.5 text-[11px] font-medium cursor-pointer ${
                conceptSubject === sub.id
                  ? 'bg-indigo-600 text-white'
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
              className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-left hover:border-indigo-500 hover:bg-indigo-50 cursor-pointer"
            >
              <div className="text-sm font-semibold text-slate-800">{snip.label}</div>
              <div className="text-xs text-slate-500">{snip.desc}</div>
            </button>
          ))}
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100">
      {/* Full-width Flat App Title Bar (Fixed at top) */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-4 py-2 text-white">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-800 px-3 text-sm font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            專案列表
          </button>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-white">{project.name}</h1>
            <Badge tone="indigo">{SUBJECT_LABELS[project.subject]}</Badge>
            <span className="text-xs text-slate-400">
              {saveStatus === 'saving' ? '儲存中…' : '已儲存'}
            </span>
          </div>
        </div>

        {/* 4 Main Mode Tabs */}
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('editor')}
            className={`flex h-9 items-center gap-1.5 rounded px-4 text-sm font-semibold cursor-pointer ${
              activeTab === 'editor' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <BookOpen className="h-4 w-4" /> 教材編輯
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('board')}
            className={`flex h-9 items-center gap-1.5 rounded px-4 text-sm font-semibold cursor-pointer ${
              activeTab === 'board' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Presentation className="h-4 w-4" /> 白板簡報
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('solid')}
            className={`flex h-9 items-center gap-1.5 rounded px-4 text-sm font-semibold cursor-pointer ${
              activeTab === 'solid' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Box className="h-4 w-4" /> 3D 立體
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bank')}
            className={`flex h-9 items-center gap-1.5 rounded px-4 text-sm font-semibold cursor-pointer ${
              activeTab === 'bank' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Bookmark className="h-4 w-4" /> 題庫抽題 (OLE-QS)
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerateSlides}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-800 px-3 text-sm font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
          >
            <Sparkles className="h-4 w-4 text-amber-400" />
            一鍵轉簡報
          </button>
          <button
            type="button"
            onClick={() => openPrintPreview('student')}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-800 px-3 text-sm font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            列印／PDF
          </button>
          <button
            type="button"
            onClick={() => onExportZip(project)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-800 px-3 text-sm font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            匯出 .lectern
          </button>
        </div>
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
              onStyleThemeChange={handleStyleThemeChange}
              onChange={handleChapterChange}
              onSplitChapter={handleSplitChapter}
              onSendToBoard={handleSendBlockToBoard}
              onSaveToBank={handleSaveToBank}
              onImportWordClick={() => docxInputRef.current?.click()}
              onPrintClick={() => openPrintPreview('student')}
              onEditorReady={(ed) => {
                editorRef.current = ed;
              }}
              leftSidebar={editorLeftSidebar}
            />
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">載入章節中…</div>
          ))}

        {activeTab === 'board' && (
          <div className="flex-1 overflow-y-auto p-4">
            {board ? (
              <BoardWorkspace
                board={board}
                onChange={handleBoardChange}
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
              <Card className="p-8 text-center text-sm text-slate-400">載入白板中…</Card>
            )}
          </div>
        )}

        {activeTab === 'solid' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto w-full max-w-6xl">
              <SolidStudio onInsertSvgToHandout={handleInsertSolidSvg} />
            </div>
          </div>
        )}

        {activeTab === 'bank' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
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

      {/* Print Preview Modal */}
      {printOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex h-[88vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">列印與 PDF 預覽</span>
                {(['student', 'teacher', 'answer-sheet'] as PrintEdition[]).map((ed) => (
                  <button
                    key={ed}
                    type="button"
                    onClick={() => openPrintPreview(ed)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      printEdition === ed
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {ed === 'student' ? '學生版' : ed === 'teacher' ? '教師版' : '獨立簡答表'}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    const w = window.open('', '_blank');
                    if (w) {
                      const htmlWithBase = printHtml.replace(
                        '<head>',
                        `<head><base href="${document.baseURI}">`,
                      );
                      w.document.write(htmlWithBase);
                      w.document.close();
                      w.onload = () => w.print();
                    }
                  }}
                >
                  <Printer className="h-4 w-4" /> 列印 / 另存 PDF
                </Button>
                <button
                  type="button"
                  onClick={() => setPrintOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <iframe
              title="Print Preview"
              srcDoc={printHtml}
              className="flex-1 w-full rounded-b-2xl bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
