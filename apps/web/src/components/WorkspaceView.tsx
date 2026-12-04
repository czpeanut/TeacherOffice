import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { Board, ChapterDoc, ProjectMeta, StorageAdapter } from '@lectern/model';
import { HandoutEditor, type EditionMode, type Editor } from '@lectern/editor';
import { BoardWorkspace } from '@lectern/board';
import { SolidStudio } from '@lectern/solid';
import { renderProjectToPrintHtml, type PrintEdition } from '@lectern/print';
import {
  extractPlainText,
  generateSlidesFromChapter,
  importWordFileToChapterDoc,
  QuestionBankStore,
  SUBJECT_PACK_SNIPPETS,
  type BankItem,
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
  Trash2,
  X,
} from 'lucide-react';
import { LAYOUT_LABELS, PACK_LABELS, SUBJECT_LABELS } from '../labels.js';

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

  // Question Bank state
  const bankStore = useMemo(() => new QuestionBankStore(), []);
  const [bankItems, setBankItems] = useState<BankItem[]>([]);
  const [bankQuery, setBankQuery] = useState('');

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

  const refreshBank = useCallback(
    async (q = bankQuery) => {
      const items = await bankStore.listItems(q);
      setBankItems(items);
    },
    [bankStore, bankQuery],
  );

  useEffect(() => {
    if (activeTab === 'bank') {
      refreshBank();
    }
  }, [activeTab, refreshBank]);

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
    });
    setPrintEdition(ed);
    setPrintHtml(html);
    setPrintOpen(true);
  };

  const activePackSnippets = useMemo(
    () =>
      project.enabledPacks.length > 0
        ? SUBJECT_PACK_SNIPPETS.filter((s) => project.enabledPacks.includes(s.pack))
        : SUBJECT_PACK_SNIPPETS,
    [project.enabledPacks],
  );

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" />
              專案列表
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900">{project.name}</h1>
                <Badge tone="indigo">{SUBJECT_LABELS[project.subject]}</Badge>
                <Badge tone="slate">{LAYOUT_LABELS[project.layout]}</Badge>
                <span className="text-xs text-slate-400">
                  {saveStatus === 'saving' ? '儲存中…' : '已自動儲存'}
                </span>
              </div>
              {project.enabledPacks.length > 0 && (
                <p className="text-[11px] text-slate-500">
                  已啟用積木包：{project.enabledPacks.map((p) => PACK_LABELS[p].name).join('、')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-slate-300 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('editor')}
                className={`flex h-9 items-center gap-1.5 rounded px-3.5 text-sm font-medium cursor-pointer ${
                  activeTab === 'editor' ? 'bg-white text-indigo-700 border border-slate-200' : 'text-slate-700'
                }`}
              >
                <BookOpen className="h-4 w-4" /> 教材編輯器
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('board')}
                className={`flex h-9 items-center gap-1.5 rounded px-3.5 text-sm font-medium cursor-pointer ${
                  activeTab === 'board' ? 'bg-white text-indigo-700 border border-slate-200' : 'text-slate-700'
                }`}
              >
                <Presentation className="h-4 w-4" /> 白板與簡報
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('solid')}
                className={`flex h-9 items-center gap-1.5 rounded px-3.5 text-sm font-medium cursor-pointer ${
                  activeTab === 'solid' ? 'bg-white text-indigo-700 border border-slate-200' : 'text-slate-700'
                }`}
              >
                <Box className="h-4 w-4" /> 3D 立體
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('bank')}
                className={`flex h-9 items-center gap-1.5 rounded px-3.5 text-sm font-medium cursor-pointer ${
                  activeTab === 'bank' ? 'bg-white text-indigo-700 border border-slate-200' : 'text-slate-700'
                }`}
              >
                <Bookmark className="h-4 w-4" /> 個人題庫
              </button>
            </div>

            <Button variant="secondary" size="sm" onClick={handleGenerateSlides}>
              <Sparkles className="h-4 w-4 text-indigo-600" />
              一鍵轉簡報
            </Button>
            <Button variant="secondary" size="sm" onClick={() => openPrintPreview('student')}>
              <Printer className="h-4 w-4" />
              列印／PDF
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onExportZip(project)}>
              <Download className="h-4 w-4" />
              匯出 .lectern
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        {activeTab === 'editor' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Chapter Tree + Subject Pack Snippets Sidebar */}
            <aside className="space-y-4 lg:col-span-3">
              <Card className="p-3.5">
                <div className="mb-2.5 flex items-center justify-between">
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

                <div className="space-y-1.5">
                  {project.chapters.map((ch, idx) => (
                    <div
                      key={ch.id}
                      onClick={() => setActiveChapterId(ch.id)}
                      onDoubleClick={() => handleRenameChapter(ch.id)}
                      className={`group flex items-center justify-between rounded-md px-3 py-2.5 text-sm cursor-pointer ${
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
                    className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Merge className="h-3.5 w-3.5" /> 與下一章合併
                  </button>
                )}
              </Card>

              <Card className="p-4">
                <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  學科積木快捷
                </h2>
                <div className="space-y-2">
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
              </Card>
            </aside>

            {/* TipTap Handout Editor */}
            <section className="lg:col-span-9">
              {chapter ? (
                <HandoutEditor
                  chapterId={chapter.id}
                  initialContent={{ type: 'doc', content: chapter.content }}
                  edition={edition}
                  onEditionChange={setEdition}
                  choiceStyle={project.choiceStyle}
                  onChange={handleChapterChange}
                  onSplitChapter={handleSplitChapter}
                  onSendToBoard={handleSendBlockToBoard}
                  onSaveToBank={handleSaveToBank}
                  onImportWordClick={() => docxInputRef.current?.click()}
                  onPrintClick={() => openPrintPreview('student')}
                  onEditorReady={(ed) => {
                    editorRef.current = ed;
                  }}
                />
              ) : (
                <Card className="p-8 text-center text-sm text-slate-400">載入章節中…</Card>
              )}
            </section>
          </div>
        )}

        {activeTab === 'board' &&
          (board ? (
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
          ))}

        {activeTab === 'solid' && (
          <SolidStudio onInsertSvgToHandout={handleInsertSolidSvg} />
        )}

        {activeTab === 'bank' && (
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">個人本機題庫</h2>
                <p className="text-xs text-slate-500">
                  在教材編輯器點擊題目右上角「存題庫」，即可在此搜尋並一鍵插入新考卷。
                </p>
              </div>
              <input
                type="search"
                value={bankQuery}
                onChange={(e) => {
                  setBankQuery(e.target.value);
                  refreshBank(e.target.value);
                }}
                placeholder="搜尋題目關鍵字或標籤…"
                className="w-64 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {bankItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-400">
                題庫尚無題目
              </div>
            ) : (
              <div className="space-y-2.5">
                {bankItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-800">{item.title}</div>
                      <div className="mt-1 flex gap-1.5">
                        {item.tags.map((t) => (
                          <Badge key={t} tone="slate">
                            {t}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => {
                          if (editorRef.current) {
                            editorRef.current.chain().focus().insertContent(item.nodeJson).run();
                            setActiveTab('editor');
                          }
                        }}
                      >
                        插入講義
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          await bankStore.deleteItem(item.id);
                          refreshBank();
                        }}
                        className="text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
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
                      w.document.write(printHtml);
                      w.document.close();
                      w.print();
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
