import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  drawRandomQuestions,
  fetchOleqsBankDocument,
  listOleqsBankFiles,
  oleqsQuestionToTipTapNode,
  QuestionBankStore,
  type BankItem,
  type OleqsBankFileMeta,
  type OleqsQuestion,
} from '@lectern/packs';
import { Badge, Button, Card } from '@lectern/ui';
import { Dices, Github, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';

interface QuestionBankPanelProps {
  onInsertNodesToEditor: (nodes: Array<Record<string, unknown>>) => void;
}

export function QuestionBankPanel({ onInsertNodesToEditor }: QuestionBankPanelProps) {
  const [subTab, setSubTab] = useState<'github' | 'local'>('github');

  // GitHub OLE-QS state
  const [repo, setRepo] = useState('czpeanut/OLE-QS');
  const [files, setFiles] = useState<OleqsBankFileMeta[]>([]);
  const [subjectFilter, setSubjectFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [examFilter, setExamFilter] = useState('');
  const [fileSearch, setFileSearch] = useState('');
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);

  const [loadedQuestions, setLoadedQuestions] = useState<OleqsQuestion[]>([]);
  const [unitFilter, setUnitFilter] = useState('');
  const [questionSearch, setQuestionSearch] = useState('');
  const [drawCount, setDrawCount] = useState(5);

  // Local QuestionBank state
  const bankStore = useMemo(() => new QuestionBankStore(), []);
  const [localItems, setLocalItems] = useState<BankItem[]>([]);
  const [localQuery, setLocalQuery] = useState('');

  const refreshLocal = useCallback(
    async (q = localQuery) => {
      const items = await bankStore.listItems(q);
      setLocalItems(items);
    },
    [bankStore, localQuery],
  );

  useEffect(() => {
    refreshLocal();
  }, [refreshLocal]);

  const handleFetchRepoFiles = useCallback(async () => {
    setLoadingFiles(true);
    setGithubError(null);
    try {
      const list = await listOleqsBankFiles(repo.trim());
      setFiles(list);
      if (list.length > 0) {
        setLoadingQuestions(true);
        try {
          const doc = await fetchOleqsBankDocument(repo.trim(), list[0].path);
          setLoadedQuestions(doc.questions);
        } finally {
          setLoadingQuestions(false);
        }
      }
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : '讀取 GitHub 題庫失敗');
    } finally {
      setLoadingFiles(false);
    }
  }, [repo]);

  useEffect(() => {
    handleFetchRepoFiles();
  }, [handleFetchRepoFiles]);

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return files.filter((f) => {
      if (subjectFilter && !f.subject.includes(subjectFilter)) return false;
      if (gradeFilter && f.grade !== gradeFilter) return false;
      if (examFilter && f.examSeq !== examFilter) return false;
      if (q && !f.filename.toLowerCase().includes(q) && !f.school.includes(q) && !f.city.includes(q)) {
        return false;
      }
      return true;
    });
  }, [files, subjectFilter, gradeFilter, examFilter, fileSearch]);

  const handleLoadFile = async (file: OleqsBankFileMeta) => {
    setLoadingQuestions(true);
    setGithubError(null);
    try {
      const doc = await fetchOleqsBankDocument(repo.trim(), file.path);
      setLoadedQuestions(doc.questions);
      setUnitFilter('');
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : '載入考卷題目失敗');
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleBatchLoadMatching = async () => {
    const targets = filteredFiles.slice(0, 8);
    if (targets.length === 0) return;
    setLoadingQuestions(true);
    setGithubError(null);
    try {
      const docs = await Promise.all(targets.map((f) => fetchOleqsBankDocument(repo.trim(), f.path)));
      const merged = docs.flatMap((d) => d.questions);
      setLoadedQuestions(merged);
      setUnitFilter('');
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : '批次載入題庫失敗');
    } finally {
      setLoadingQuestions(false);
    }
  };

  const availableUnits = useMemo(() => {
    const set = new Set<string>();
    for (const q of loadedQuestions) {
      const label = q.tags?.textbook || q.tags?.chapter?.title;
      if (label) set.add(label);
    }
    return Array.from(set).sort();
  }, [loadedQuestions]);

  const filteredQuestions = useMemo(() => {
    const kw = questionSearch.trim().toLowerCase();
    return loadedQuestions.filter((q) => {
      const unitLabel = q.tags?.textbook || q.tags?.chapter?.title || '';
      if (unitFilter && unitLabel !== unitFilter) return false;
      if (kw && !q.stem.toLowerCase().includes(kw) && !unitLabel.toLowerCase().includes(kw)) {
        return false;
      }
      return true;
    });
  }, [loadedQuestions, unitFilter, questionSearch]);

  const handleDrawRandomFromGithub = () => {
    const picked = drawRandomQuestions(filteredQuestions, drawCount);
    if (picked.length === 0) return;
    onInsertNodesToEditor(picked.map(oleqsQuestionToTipTapNode));
  };

  const handleDrawRandomFromLocal = () => {
    const picked = drawRandomQuestions(localItems, drawCount);
    if (picked.length === 0) return;
    onInsertNodesToEditor(picked.map((item) => item.nodeJson));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-md border border-slate-300 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubTab('github')}
            className={`inline-flex h-9 items-center gap-2 rounded px-4 text-sm font-semibold cursor-pointer ${
              subTab === 'github' ? 'bg-white text-indigo-700 border border-slate-200' : 'text-slate-700'
            }`}
          >
            <Github className="h-4 w-4" /> GitHub 題庫 (OLE-QS)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('local')}
            className={`inline-flex h-9 items-center gap-2 rounded px-4 text-sm font-semibold cursor-pointer ${
              subTab === 'local' ? 'bg-white text-indigo-700 border border-slate-200' : 'text-slate-700'
            }`}
          >
            本機個人題庫 ({localItems.length})
          </button>
        </div>
      </div>

      {subTab === 'github' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Repo & Scope File Picker */}
          <Card className="p-4 lg:col-span-4 space-y-3">
            <div className="text-sm font-bold text-slate-900">1. 連線 GitHub 題庫</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                className="h-10 flex-1 rounded-md border border-slate-300 px-3 text-sm"
                placeholder="owner/repo"
              />
              <Button size="sm" variant="secondary" onClick={handleFetchRepoFiles} disabled={loadingFiles}>
                <RefreshCw className={`h-4 w-4 ${loadingFiles ? 'animate-spin' : ''}`} />
              </Button>
            </div>

            {githubError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                {githubError}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="h-10 rounded-md border border-slate-300 bg-white px-2 text-sm"
              >
                <option value="">全部科目</option>
                <option value="數學">數學</option>
                <option value="國文">國文</option>
                <option value="英語">英語</option>
                <option value="自然">自然</option>
                <option value="社會">社會</option>
              </select>
              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="h-10 rounded-md border border-slate-300 bg-white px-2 text-sm"
              >
                <option value="">全部年級</option>
                <option value="7">7 年級</option>
                <option value="8">8 年級</option>
                <option value="9">9 年級</option>
              </select>
              <select
                value={examFilter}
                onChange={(e) => setExamFilter(e.target.value)}
                className="h-10 rounded-md border border-slate-300 bg-white px-2 text-sm"
              >
                <option value="">全部段考</option>
                <option value="1">第 1 次</option>
                <option value="2">第 2 次</option>
                <option value="3">第 3 次</option>
              </select>
            </div>

            <input
              type="search"
              value={fileSearch}
              onChange={(e) => setFileSearch(e.target.value)}
              placeholder="搜尋學校或縣市（如：五權、衛道）"
              className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
            />

            <Button
              variant="primary"
              className="w-full"
              onClick={handleBatchLoadMatching}
              disabled={loadingQuestions || filteredFiles.length === 0}
            >
              載入目前篩選試卷題目（前 {Math.min(filteredFiles.length, 8)} 份）
            </Button>

            <div className="max-h-72 space-y-1.5 overflow-y-auto border-t border-slate-200 pt-2">
              {filteredFiles.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => handleLoadFile(f)}
                  className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:border-indigo-500 hover:bg-indigo-50 cursor-pointer"
                >
                  <span className="truncate font-medium text-slate-800">
                    {f.yearRoc ? `${f.yearRoc} ${f.city}${f.school} ${f.grade}年級` : f.filename}
                  </span>
                  <Badge tone="slate">段考 {f.examSeq || '-'}</Badge>
                </button>
              ))}
              {filteredFiles.length === 0 && !loadingFiles && (
                <p className="py-4 text-center text-xs text-slate-400">無符合條件的試卷檔案</p>
              )}
            </div>
          </Card>

          {/* Right: Loaded Questions & Random Scope Draw */}
          <Card className="p-4 lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-base font-bold text-slate-900">
                  2. 範圍篩選與隨機抽題（已載入 {loadedQuestions.length} 題，符合 {filteredQuestions.length} 題）
                </div>
                <p className="text-xs text-slate-500">
                  可依章節單元篩選範圍後，一鍵隨機抽取指定題數插入考卷或講義。
                </p>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-sm text-slate-700">抽題數</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={drawCount}
                  onChange={(e) => setDrawCount(Math.max(1, Number(e.target.value) || 1))}
                  className="h-10 w-18 rounded-md border border-slate-300 px-2.5 text-sm text-center font-semibold"
                />
                <Button
                  onClick={handleDrawRandomFromGithub}
                  disabled={filteredQuestions.length === 0}
                >
                  <Dices className="h-4 w-4" />
                  隨機抽 {Math.min(drawCount, filteredQuestions.length)} 題插入考卷
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">全部單元範圍 ({availableUnits.length})</option>
                {availableUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={questionSearch}
                  onChange={(e) => setQuestionSearch(e.target.value)}
                  placeholder="搜尋題幹關鍵字…"
                  className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm"
                />
              </div>
            </div>

            {loadingQuestions ? (
              <div className="py-12 text-center text-sm text-slate-500">正在從 GitHub 讀取試題…</div>
            ) : filteredQuestions.length === 0 ? (
              <div className="rounded-md border border-dashed border-slate-300 py-12 text-center text-sm text-slate-400">
                請先從左側點選一份試卷，或點擊「載入目前篩選試卷題目」。
              </div>
            ) : (
              <div className="max-h-[520px] space-y-2.5 overflow-y-auto pr-1">
                {filteredQuestions.slice(0, 40).map((q) => (
                  <div
                    key={q.id}
                    className="flex flex-col justify-between gap-2 rounded-md border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-slate-900">{q.stem}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {q.tags?.textbook && <Badge tone="indigo">{q.tags.textbook}</Badge>}
                        {q.answer?.length ? (
                          <Badge tone="emerald">答案：{q.answer.join(', ')}</Badge>
                        ) : null}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onInsertNodesToEditor([oleqsQuestionToTipTapNode(q)])}
                    >
                      <Plus className="h-4 w-4" /> 插入此題
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">個人本機題庫</h2>
              <p className="text-xs text-slate-500">
                在教材編輯器點擊題目右上角「存題庫」，即可在此搜尋或從篩選範圍隨機抽題插入。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={localQuery}
                onChange={(e) => {
                  setLocalQuery(e.target.value);
                  refreshLocal(e.target.value);
                }}
                placeholder="搜尋題目關鍵字或標籤…"
                className="h-10 w-56 rounded-md border border-slate-300 px-3 text-sm"
              />
              <input
                type="number"
                min={1}
                max={30}
                value={drawCount}
                onChange={(e) => setDrawCount(Math.max(1, Number(e.target.value) || 1))}
                className="h-10 w-16 rounded-md border border-slate-300 px-2 text-sm text-center"
              />
              <Button onClick={handleDrawRandomFromLocal} disabled={localItems.length === 0}>
                <Dices className="h-4 w-4" /> 隨機抽題
              </Button>
            </div>
          </div>

          {localItems.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-300 p-10 text-center text-sm text-slate-400">
              本機題庫尚無題目
            </div>
          ) : (
            <div className="space-y-2.5">
              {localItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-md border border-slate-200 p-3.5"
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
                    <Button size="sm" onClick={() => onInsertNodesToEditor([item.nodeJson])}>
                      插入講義
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await bankStore.deleteItem(item.id);
                        refreshLocal();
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
    </div>
  );
}
