import { useState } from 'react';
import type { DocumentStyleTheme, LayoutPreset } from '@lectern/model';
import { DOCUMENT_STYLE_THEME_LIST, EXAM_STYLE_THEME_LIST } from '@lectern/editor';
import { Button } from '@lectern/ui';
import {
  AlertCircle,
  ArrowRight,
  Check,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  generateAiPlan,
  specToCreatePayload,
  type AiPlannedSpec,
} from '../cloud/aiPlanner.js';
import type { BankAccess } from '../cloud/bankSource.js';
import type { SupabaseBackend } from '@lectern/cloud';
import type { CreateHandoutSubmitPayload, ExerciseLevel } from './CreateProjectModal.js';
import { LAYOUT_LABELS } from '../labels.js';

interface AiPromptPlannerBarProps {
  selectedAudience: string;
  audiences: string[];
  bank: BankAccess;
  getBackend?: () => Promise<SupabaseBackend>;
  onConfirmCreate: (payload: CreateHandoutSubmitPayload & { avoidPracticed?: boolean }) => Promise<void>;
  onClose?: () => void;
}

const LEVEL_LABELS: Array<{ id: ExerciseLevel; label: string }> = [
  { id: 'basic', label: '基礎' },
  { id: 'intermediate', label: '中等' },
  { id: 'advanced', label: '進階' },
];

export function AiPromptPlannerBar({
  selectedAudience,
  audiences,
  bank,
  getBackend,
  onConfirmCreate,
  onClose,
}: AiPromptPlannerBarProps) {
  const [prompt, setPrompt] = useState('');
  const [planningMode, setPlanningMode] = useState<'auto' | 'manual' | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [spec, setSpec] = useState<AiPlannedSpec | null>(null);
  const planning = planningMode !== null;

  const handlePlan = async (mode: 'auto' | 'manual') => {
    const q = prompt.trim();
    if (!q || planning) return;
    setPlanningMode(mode);
    setError(null);
    try {
      const planned = await generateAiPlan({
        prompt: q,
        selectedAudience,
        bank,
        getBackend,
      });
      if (mode === 'auto') {
        const payload = specToCreatePayload(planned);
        await onConfirmCreate({ ...payload, avoidPracticed: planned.avoidPracticed });
        setSpec(null);
        setPrompt('');
      } else {
        setSpec(planned);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 規劃失敗，請稍後再試');
    } finally {
      setPlanningMode(null);
    }
  };

  const handleConfirm = async () => {
    if (!spec) return;
    setCreating(true);
    setError(null);
    try {
      const payload = specToCreatePayload(spec);
      await onConfirmCreate({ ...payload, avoidPracticed: spec.avoidPracticed });
      setSpec(null);
      setPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '產出文件失敗，請稍後再試');
    } finally {
      setCreating(false);
    }
  };

  const toggleModulePath = (path: string) => {
    if (!spec) return;
    const exists = spec.selectedModulePaths.includes(path);
    setSpec({
      ...spec,
      selectedModulePaths: exists
        ? spec.selectedModulePaths.filter((p) => p !== path)
        : [...spec.selectedModulePaths, path],
    });
  };

  const toggleBankUnit = (id: string) => {
    if (!spec) return;
    const exists = spec.bankUnitIds.includes(id);
    setSpec({
      ...spec,
      bankUnitIds: exists ? spec.bankUnitIds.filter((u) => u !== id) : [...spec.bankUnitIds, id],
    });
  };

  const toggleLevel = (lvl: ExerciseLevel) => {
    if (!spec) return;
    const exists = spec.examLevels.includes(lvl);
    const next = exists ? spec.examLevels.filter((l) => l !== lvl) : [...spec.examLevels, lvl];
    setSpec({ ...spec, examLevels: next.length > 0 ? next : ['basic'] });
  };

  const themeList = spec?.docMode === 'exam' ? EXAM_STYLE_THEME_LIST : DOCUMENT_STYLE_THEME_LIST;
  const layoutChoices: LayoutPreset[] =
    spec?.docMode === 'exam' ? ['exam-single', 'exam-a4', 'exam-b4'] : ['handout', 'booklet', 'worksheet'];

  return (
    <section className="border-2 border-slate-900 bg-white p-4" aria-label="AI 對話組卷" data-ai-planner-bar="">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#12766e]" />
          <h2 className="text-xs sm:text-sm font-extrabold text-slate-950">
            自動教材／考卷產生器
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {bank.state !== 'ready' && (
            <button
              type="button"
              onClick={bank.onLogin}
              className="text-[11px] font-medium text-[#12766e] underline hover:opacity-80 cursor-pointer"
            >
              登入雲端啟用 Gemini 與段考題庫
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="收合全自動輸出"
              className="border border-slate-300 bg-white p-1 text-slate-500 hover:border-slate-900 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !planning) {
              e.preventDefault();
              void handlePlan('auto');
            }
          }}
          placeholder="輸入需求，例：幫我出國八數學 1-1 和 1-2 的隨堂考，20 題偏基礎，給 801 班"
          data-ai-prompt-input=""
          className="h-10 w-full min-w-0 flex-none sm:flex-1 border border-slate-300 bg-slate-50 px-3 text-sm focus:border-[#12766e] focus:bg-white focus:outline-none"
        />
        <div className="grid grid-cols-2 sm:flex gap-2 shrink-0">
          <Button
            type="button"
            disabled={!prompt.trim() || planning}
            onClick={() => void handlePlan('auto')}
            data-ai-auto-btn=""
            className="h-10 justify-center"
            title="依需求直接產出並進入編輯頁"
          >
            <Zap className="h-4 w-4" />
            {planningMode === 'auto' ? '產出中…' : '自動產出'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!prompt.trim() || planning}
            onClick={() => void handlePlan('manual')}
            data-ai-plan-btn=""
            className="h-10 justify-center"
            title="先顯示規格確認卡，微調後再產出"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {planningMode === 'manual' ? '規劃中…' : '手動產出'}
          </Button>
        </div>
      </div>

      {error && (
        <div className="mt-2 border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Spec Confirmation Card */}
      {spec && (
        <div
          className="mt-3 border-2 border-[#12766e] bg-teal-50/30 p-3.5 space-y-3"
          data-ai-spec-card=""
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="border border-[#12766e] bg-[#12766e] px-2 py-0.5 text-[11px] font-bold text-white">
                規格確認卡
              </span>
              <span className="border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                {spec.source === 'gemini'
                  ? `Gemini (${spec.model ?? 'flash-lite'})`
                  : '本機關鍵字解析（備援）'}
              </span>
              {spec.usage && spec.usage.promptTokens > 0 && (
                <span className="text-[10px] text-slate-500">
                  Tokens: {spec.usage.promptTokens + spec.usage.candidatesTokens}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSpec(null)}
              aria-label="關閉規格確認卡"
              className="border border-slate-300 bg-white p-1 text-slate-500 hover:border-slate-900 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {spec.reasoning && (
            <p className="text-xs text-slate-700 bg-white border border-slate-200 px-2.5 py-1.5">
              {spec.reasoning}
            </p>
          )}

          {spec.warnings.length > 0 && (
            <div className="space-y-1">
              {spec.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-300 px-2.5 py-1">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Core editable fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">類型</label>
              <div className="grid grid-cols-2 border border-slate-300 bg-white">
                {(['handout', 'exam'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      const hasCounts = Object.values(spec.examTypeCounts).some((v) => (v ?? 0) > 0);
                      setSpec({
                        ...spec,
                        docMode: m,
                        layout: m === 'exam' ? 'exam-single' : 'handout',
                        styleTheme: m === 'exam' ? 'buxiban' : 'buxiban',
                        examTypeCounts:
                          m === 'exam' && !hasCounts
                            ? { single_choice: 8, fill_in: 4, calculation: 2 }
                            : spec.examTypeCounts,
                      });
                    }}
                    className={`py-1.5 text-xs font-bold cursor-pointer ${
                      spec.docMode === m ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {m === 'handout' ? '觀念講義' : '測驗考卷'}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-700">文件標題</label>
              <input
                type="text"
                value={spec.title}
                onChange={(e) => setSpec({ ...spec, title: e.target.value })}
                className="h-8 w-full border border-slate-300 bg-white px-2.5 text-xs font-medium focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">施測對象</label>
              <select
                value={spec.audience}
                onChange={(e) => setSpec({ ...spec, audience: e.target.value })}
                className="h-8 w-full border border-slate-300 bg-white px-2 text-xs font-medium focus:border-slate-900 focus:outline-none"
              >
                <option value="">不選擇對象</option>
                {spec.audience && !audiences.includes(spec.audience) && (
                  <option value={spec.audience}>{spec.audience}（新班級）</option>
                )}
                {audiences.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">紙張版面</label>
              <div className="flex flex-wrap gap-1">
                {layoutChoices.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setSpec({ ...spec, layout: l })}
                    className={`border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                      spec.layout === l
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {LAYOUT_LABELS[l]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">美編版型</label>
              <div className="flex flex-wrap gap-1">
                {themeList.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSpec({ ...spec, styleTheme: t.id as DocumentStyleTheme })}
                    className={`border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                      spec.styleTheme === t.id
                        ? 'border-[#12766e] bg-[#12766e] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t.shortName}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Selected Textbook Modules */}
          {spec.candidateModules.length > 0 && (
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                對應課綱觀念模組（已選 {spec.selectedModulePaths.length} 節，可點選增減）
              </label>
              <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto border border-slate-200 bg-white p-2">
                {spec.candidateModules.map((m) => {
                  const checked = spec.selectedModulePaths.includes(m.path);
                  return (
                    <button
                      key={m.path}
                      type="button"
                      onClick={() => toggleModulePath(m.path)}
                      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] cursor-pointer ${
                        checked
                          ? 'border-[#12766e] bg-[#12766e] text-white font-semibold'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-slate-900'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                      {m.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Selected Bank Units */}
          {spec.candidateBankUnits.length > 0 && (
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                對應歷屆段考題庫章節（已選 {spec.bankUnitIds.length} 個）
              </label>
              <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto border border-slate-200 bg-white p-2">
                {spec.candidateBankUnits.map((u) => {
                  const checked = spec.bankUnitIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleBankUnit(u.id)}
                      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] cursor-pointer ${
                        checked
                          ? 'border-indigo-700 bg-indigo-700 text-white font-semibold'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-slate-900'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                      {u.pub ? `[${u.pub}] ` : ''}{u.code} {u.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Exam counts & difficulty */}
          {spec.docMode === 'exam' && (
            <div className="flex flex-wrap items-center gap-3 border border-slate-200 bg-white p-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-slate-700">
                  {spec.examLevelCounts ? '難度配比：' : '難度：'}
                </span>
                {spec.examLevelCounts ? (
                  <>
                    {LEVEL_LABELS.map((lv) => (
                      <label
                        key={lv.id}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700"
                      >
                        {lv.label}
                        <input
                          type="number"
                          min={0}
                          max={40}
                          value={spec.examLevelCounts?.[lv.id] ?? 0}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            const nextCounts = { ...spec.examLevelCounts, [lv.id]: val };
                            const nextLevels = LEVEL_LABELS.filter((x) => (nextCounts[x.id] ?? 0) > 0).map(
                              (x) => x.id,
                            );
                            setSpec({
                              ...spec,
                              examLevelCounts: nextCounts,
                              examLevels: nextLevels.length > 0 ? nextLevels : ['basic'],
                            });
                          }}
                          className="h-7 w-11 border border-slate-300 px-1 text-center text-xs"
                        />
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSpec({ ...spec, examLevelCounts: undefined })}
                      className="text-[10px] text-slate-500 underline hover:text-slate-900 cursor-pointer ml-1"
                    >
                      不限配比
                    </button>
                  </>
                ) : (
                  <>
                    {LEVEL_LABELS.map((lv) => {
                      const active = spec.examLevels.includes(lv.id);
                      return (
                        <button
                          key={lv.id}
                          type="button"
                          onClick={() => toggleLevel(lv.id)}
                          className={`border px-2 py-0.5 text-[11px] cursor-pointer ${
                            active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600'
                          }`}
                        >
                          {lv.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() =>
                        setSpec({
                          ...spec,
                          examLevelCounts: {
                            basic: spec.examLevels.includes('basic') ? 5 : 0,
                            intermediate: spec.examLevels.includes('intermediate') ? 3 : 0,
                            advanced: spec.examLevels.includes('advanced') ? 2 : 0,
                          },
                        })
                      }
                      className="text-[10px] text-[#12766e] underline hover:opacity-80 cursor-pointer ml-1"
                    >
                      指定配比
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'single_choice', label: '單選' },
                    { key: 'multi_choice', label: '多選' },
                    { key: 'fill_in', label: '填充' },
                    { key: 'calculation', label: '計算' },
                    { key: 'short_answer', label: '簡答' },
                  ] as const
                ).map(({ key, label }) => (
                  <label key={key} className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700">
                    {label}
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={spec.examTypeCounts[key] ?? 0}
                      onChange={(e) =>
                        setSpec({
                          ...spec,
                          examTypeCounts: {
                            ...spec.examTypeCounts,
                            [key]: Math.max(0, Number(e.target.value) || 0),
                          },
                        })
                      }
                      className="h-7 w-12 border border-slate-300 px-1 text-center text-xs"
                    />
                  </label>
                ))}
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={spec.includeDetail}
                  onChange={(e) => setSpec({ ...spec, includeDetail: e.target.checked })}
                />
                教師版附完整詳解
              </label>

              {spec.audience && (
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={spec.avoidPracticed}
                    onChange={(e) => setSpec({ ...spec, avoidPracticed: e.target.checked })}
                  />
                  避開 {spec.audience} 已練習題目
                </label>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button type="button" size="sm" variant="secondary" onClick={() => setSpec(null)}>
              <RotateCcw className="h-3.5 w-3.5" /> 重新輸入
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={creating || !spec.title.trim()}
              onClick={() => void handleConfirm()}
              data-ai-confirm-create=""
            >
              {creating ? '正在產出…' : `確認產出${spec.docMode === 'exam' ? '考卷' : '講義'}並開始編輯`}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
