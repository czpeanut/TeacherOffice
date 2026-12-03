import { useEffect, useState } from 'react';
import type { Board, ChapterDoc, ProjectMeta, StorageAdapter } from '@lectern/model';
import { Badge, Button, Card } from '@lectern/ui';
import { ArrowLeft, BookOpen, Download, Presentation } from 'lucide-react';
import { LAYOUT_LABELS, PACK_LABELS, SUBJECT_LABELS } from '../labels.js';

interface WorkspaceViewProps {
  project: ProjectMeta;
  storage: StorageAdapter;
  onBack: () => void;
  onExportZip: (project: ProjectMeta) => Promise<void>;
}

export function WorkspaceView({ project, storage, onBack, onExportZip }: WorkspaceViewProps) {
  const [activeTab, setActiveTab] = useState<'editor' | 'board'>('editor');
  const [chapter, setChapter] = useState<ChapterDoc | null>(null);
  const [board, setBoard] = useState<Board | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      const firstCh = project.chapters[0];
      const firstBoard = project.boards[0];
      const [chDoc, boardDoc] = await Promise.all([
        firstCh ? storage.loadChapter(project.id, firstCh.id) : Promise.resolve(null),
        firstBoard ? storage.loadBoard(project.id, firstBoard.id) : Promise.resolve(null),
      ]);
      if (!cancelled) {
        setChapter(chDoc);
        setBoard(boardDoc);
      }
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [project, storage]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" />
              專案列表
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900 sm:text-lg">{project.name}</h1>
                <Badge tone="indigo">{SUBJECT_LABELS[project.subject]}</Badge>
                <Badge tone="slate">{LAYOUT_LABELS[project.layout]}</Badge>
              </div>
              <p className="text-xs text-slate-500">
                儲存模式：{storage.kind === 'indexeddb' ? '瀏覽器本機 (IndexedDB)' : '本機資料夾'}
                {project.enabledPacks.length > 0 &&
                  ` · 已啟用：${project.enabledPacks.map((p) => PACK_LABELS[p].name).join('、')}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('editor')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'editor'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="h-4 w-4" />
                教材編輯器
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('board')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'board'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Presentation className="h-4 w-4" />
                白板與簡報
              </button>
            </div>
            <Button variant="secondary" size="sm" onClick={() => onExportZip(project)}>
              <Download className="h-4 w-4" />
              匯出 .lectern
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        {activeTab === 'editor' ? (
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {chapter?.title ?? '載入中…'}
                </h2>
                <p className="text-xs text-slate-500">
                  P0 骨架驗證：章節資料已成功從 {storage.kind} 讀取（P1 將接入 TipTap 與 MathLive 編輯器）
                </p>
              </div>
              <Badge tone="emerald">Schema v{project.schemaVersion}</Badge>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-xs text-slate-100">
              {JSON.stringify(chapter, null, 2)}
            </pre>
          </Card>
        ) : (
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {board?.title ?? '載入中…'}
                </h2>
                <p className="text-xs text-slate-500">
                  P0 骨架驗證：白板／簡報資料已成功從 {storage.kind} 讀取（P3 將接入 Konva 畫布與簡報版面）
                </p>
              </div>
              <Badge tone="emerald">{board?.aspect ?? '16:9'}</Badge>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-xs text-slate-100">
              {JSON.stringify(board, null, 2)}
            </pre>
          </Card>
        )}
      </main>
    </div>
  );
}
