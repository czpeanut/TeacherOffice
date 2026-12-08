import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  RECOMMENDED_PACKS_BY_SUBJECT,
  type DocumentStyleTheme,
  type LayoutPreset,
  type Subject,
  type SubjectPack,
} from '@lectern/model';
import { DOCUMENT_STYLE_THEME_LIST } from '@lectern/editor';
import { fetchTextbookIndex, type TextbookIndex } from '@lectern/packs';
import { Button, RollingTriangleLoader } from '@lectern/ui';
import { BookOpen, CheckSquare, FileText, Search, Sparkles, Square, X } from 'lucide-react';
import { LAYOUT_LABELS } from '../labels.js';

export interface CreateHandoutSubmitPayload {
  name: string;
  subject: Subject;
  enabledPacks: SubjectPack[];
  layout: LayoutPreset;
  styleTheme: DocumentStyleTheme;
  authorCredit: string;
  docMode: 'handout' | 'exam';
  selectedSectionIds: string[];
  selectedModulePaths: string[];
  grade?: number;
  stage?: 'junior_high' | 'senior_high';
}

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CreateHandoutSubmitPayload) => Promise<void>;
}

const GRADE_SHORT_LABELS: Record<number, string> = {
  7: '國七',
  8: '國八',
  9: '國九',
  10: '高一',
  11: '高二',
  12: '高三',
};

const LAYOUTS = Object.keys(LAYOUT_LABELS) as LayoutPreset[];

function mapCurriculumSubjectToAppSubject(subKey: string): Subject {
  if (subKey === 'math' || subKey === 'chinese' || subKey === 'english') {
    return subKey;
  }
  if (['science', 'biology', 'physics', 'chemistry', 'earth_science'].includes(subKey)) {
    return 'science';
  }
  if (['social', 'history', 'geography', 'civics'].includes(subKey)) {
    return 'social';
  }
  return 'general';
}

export function CreateProjectModal({ open, onClose, onCreate }: CreateProjectModalProps) {
  const [textbookIndex, setTextbookIndex] = useState<TextbookIndex | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(false);

  const [docMode, setDocMode] = useState<'handout' | 'exam'>('handout');
  const [selectedGrade, setSelectedGrade] = useState<number>(8);
  const [selectedCurriculumSubject, setSelectedCurriculumSubject] = useState<string>('math');
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([]);
  const [sectionSearch, setSectionSearch] = useState('');

  const [styleTheme, setStyleTheme] = useState<DocumentStyleTheme>('buxiban');
  const [layout, setLayout] = useState<LayoutPreset>('handout');
  const [name, setName] = useState('國八數學｜1-1 乘法公式 觀念講義');
  const [nameEdited, setNameEdited] = useState(false);
  const [authorCredit, setAuthorCredit] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || textbookIndex) return;
    let cancelled = false;
    setLoadingIndex(true);
    fetchTextbookIndex()
      .then((idx) => {
        if (!cancelled) setTextbookIndex(idx);
      })
      .catch(() => {
        // fallback if offline
      })
      .finally(() => {
        if (!cancelled) setLoadingIndex(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, textbookIndex]);

  const gradeObj = useMemo(() => {
    if (!textbookIndex) return null;
    return (
      textbookIndex.grades.find((g) => g.grade === selectedGrade) ?? textbookIndex.grades[0] ?? null
    );
  }, [textbookIndex, selectedGrade]);

  const subjectObj = useMemo(() => {
    if (!gradeObj) return null;
    return (
      gradeObj.subjects.find((s) => s.subject === selectedCurriculumSubject) ??
      gradeObj.subjects[0] ??
      null
    );
  }, [gradeObj, selectedCurriculumSubject]);

  // Keep selectedCurriculumSubject valid when grade changes
  useEffect(() => {
    if (!gradeObj || gradeObj.subjects.length === 0) return;
    if (!gradeObj.subjects.some((s) => s.subject === selectedCurriculumSubject)) {
      setSelectedCurriculumSubject(gradeObj.subjects[0].subject);
    }
  }, [gradeObj, selectedCurriculumSubject]);

  // Pre-check first section when grade/subject changes so teacher can create right away or multi-select more
  useEffect(() => {
    if (!subjectObj) return;
    const firstSec = subjectObj.units[0]?.sections[0];
    setSelectedSectionIds(firstSec ? [firstSec.id] : []);
  }, [subjectObj]);

  const allSubjectSections = useMemo(() => {
    if (!subjectObj) return [];
    return subjectObj.units.flatMap((u) => u.sections);
  }, [subjectObj]);

  const filteredUnits = useMemo(() => {
    if (!subjectObj) return [];
    const q = sectionSearch.trim().toLowerCase();
    if (!q) return subjectObj.units;
    return subjectObj.units
      .map((u) => ({
        ...u,
        sections: u.sections.filter((s) =>
          `${u.unit_title} ${s.section_code} ${s.section_title}`.toLowerCase().includes(q),
        ),
      }))
      .filter((u) => u.sections.length > 0);
  }, [subjectObj, sectionSearch]);

  // Auto-generate natural handout title whenever checked sections or mode changes (unless user manually typed)
  useEffect(() => {
    if (nameEdited || !gradeObj || !subjectObj) return;
    const gradeShort = GRADE_SHORT_LABELS[gradeObj.grade] ?? `${gradeObj.grade}年級`;
    const checked = allSubjectSections.filter((s) => selectedSectionIds.includes(s.id));
    const modeSuffix = docMode === 'exam' ? '評量試卷' : '觀念講義';
    if (checked.length === 0) {
      setName(`${gradeShort}${subjectObj.subject_name}｜自訂${modeSuffix}`);
    } else if (checked.length === 1) {
      setName(
        `${gradeShort}${subjectObj.subject_name}｜${checked[0].section_code} ${checked[0].section_title} ${modeSuffix}`,
      );
    } else {
      setName(
        `${gradeShort}${subjectObj.subject_name}｜${checked[0].section_code} ${checked[0].section_title} 等 ${checked.length} 節${modeSuffix}`,
      );
    }
  }, [nameEdited, gradeObj, subjectObj, allSubjectSections, selectedSectionIds, docMode]);

  if (!open) return null;

  const toggleSection = (secId: string) => {
    setSelectedSectionIds((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId],
    );
  };

  const toggleUnit = (sectionIdsInUnit: string[]) => {
    const allChecked = sectionIdsInUnit.every((id) => selectedSectionIds.includes(id));
    setSelectedSectionIds((prev) => {
      if (allChecked) {
        return prev.filter((id) => !sectionIdsInUnit.includes(id));
      }
      const next = new Set(prev);
      for (const id of sectionIdsInUnit) next.add(id);
      return Array.from(next);
    });
  };

  const selectAllInSubject = () => {
    setSelectedSectionIds(allSubjectSections.map((s) => s.id));
  };

  const clearAllInSubject = () => {
    setSelectedSectionIds([]);
  };

  const handleModeSwitch = (nextMode: 'handout' | 'exam') => {
    setDocMode(nextMode);
    setLayout(nextMode === 'exam' ? 'exam-a4' : 'handout');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const appSubject = mapCurriculumSubjectToAppSubject(selectedCurriculumSubject);
      const selectedPaths = allSubjectSections
        .filter((s) => selectedSectionIds.includes(s.id))
        .map((s) => s.module_path);

      await onCreate({
        name: name.trim(),
        subject: appSubject,
        enabledPacks: RECOMMENDED_PACKS_BY_SUBJECT[appSubject],
        layout,
        styleTheme,
        authorCredit: authorCredit.trim(),
        docMode,
        selectedSectionIds,
        selectedModulePaths: selectedPaths,
        grade: gradeObj?.grade ?? selectedGrade,
        stage: gradeObj?.stage ?? (selectedGrade >= 10 ? 'senior_high' : 'junior_high'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 overflow-y-auto lectern-enter">
      <div className="w-full max-w-4xl border-2 border-slate-900 bg-white shadow-[10px_10px_0px_#0f172a]">
        <div className="h-1.5 w-full lectern-gradient-bar" />

        <div className="flex items-center justify-between border-b border-slate-300 px-5 py-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-950">編製新講義／試卷</h2>
            <p className="text-xs text-slate-500">
              參考題庫勾選章節範圍與美編版型，系統將自動鋪排可編修的模組化觀念、例題與基礎練習題。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center border border-slate-300 text-slate-600 hover:border-slate-900 hover:text-slate-950 cursor-pointer"
            aria-label="關閉"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[86vh] overflow-y-auto">
          {/* Step 1: Mode Switch */}
          <div>
            <label className="mb-1.5 block text-xs font-extrabold uppercase tracking-wide text-slate-700">
              1. 選擇編製類型
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleModeSwitch('handout')}
                className={`flex items-start gap-2.5 border p-2.5 text-left transition-all cursor-pointer ${
                  docMode === 'handout'
                    ? 'border-2 border-slate-900 bg-indigo-50/70'
                    : 'border-slate-300 bg-white hover:border-slate-500'
                }`}
              >
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
                <div>
                  <div className="text-sm font-bold text-slate-950">單元觀念講義</div>
                  <div className="text-xs text-slate-600">
                    勾選章節自動鋪排模組化觀念框、圖表、例題詳解與基礎練習題
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('exam')}
                className={`flex items-start gap-2.5 border p-2.5 text-left transition-all cursor-pointer ${
                  docMode === 'exam'
                    ? 'border-2 border-slate-900 bg-indigo-50/70'
                    : 'border-slate-300 bg-white hover:border-slate-500'
                }`}
              >
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700" />
                <div>
                  <div className="text-sm font-bold text-slate-950">段考／隨堂試卷</div>
                  <div className="text-xs text-slate-600">
                    自動套用考卷抬頭、學生班級座號欄與所選範圍基礎試題
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Step 2: Grade + Subject + Checkbox Chapter Picker */}
          <div className="space-y-2.5 border border-slate-300 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
                2. 勾選課綱章節範圍（支援跨單元複選，共 218 單元模組）
              </span>
              <span className="border border-indigo-400 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-900">
                已勾選 {selectedSectionIds.length} 個章節
              </span>
            </div>

            {loadingIndex ? (
              <RollingTriangleLoader compact label="載入國高中課綱章節清單…" />
            ) : (
              <>
                {/* Grade Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-bold text-slate-600">年級：</span>
                  {(textbookIndex?.grades ?? []).map((g) => {
                    const active = g.grade === (gradeObj?.grade ?? selectedGrade);
                    return (
                      <button
                        key={g.grade}
                        type="button"
                        onClick={() => setSelectedGrade(g.grade)}
                        className={`border px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {GRADE_SHORT_LABELS[g.grade] ?? `${g.grade}年級`}
                      </button>
                    );
                  })}
                </div>

                {/* Subject Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-bold text-slate-600">科目：</span>
                  {(gradeObj?.subjects ?? []).map((sub) => {
                    const active = sub.subject === subjectObj?.subject;
                    return (
                      <button
                        key={sub.subject}
                        type="button"
                        onClick={() => setSelectedCurriculumSubject(sub.subject)}
                        className={`border px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-indigo-700 bg-indigo-700 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {sub.subject_name}
                      </button>
                    );
                  })}
                </div>

                {/* Search + Select All Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={sectionSearch}
                      onChange={(e) => setSectionSearch(e.target.value)}
                      placeholder="搜尋章節名稱或節次（例：1-1、多項式、畢氏定理）…"
                      className="h-8 w-full border border-slate-300 bg-white pl-8 pr-3 text-xs focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllInSubject}
                      className="inline-flex h-8 items-center gap-1 border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-slate-900 cursor-pointer"
                    >
                      <CheckSquare className="h-3.5 w-3.5 text-indigo-700" /> 全選本科
                    </button>
                    <button
                      type="button"
                      onClick={clearAllInSubject}
                      className="inline-flex h-8 items-center gap-1 border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-600 hover:border-slate-900 cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5" /> 清除勾選
                    </button>
                  </div>
                </div>

                {/* Unit & Section Checkbox Tree */}
                <div className="max-h-40 overflow-y-auto border border-slate-300 bg-white divide-y divide-slate-200">
                  {filteredUnits.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      {textbookIndex ? '查無符合的章節' : '尚未載入課綱章節索引（可先建立空白講義）'}
                    </div>
                  ) : (
                    filteredUnits.map((unit) => {
                      const unitIds = unit.sections.map((s) => s.id);
                      const checkedCount = unitIds.filter((id) => selectedSectionIds.includes(id)).length;
                      const allUnitChecked = unitIds.length > 0 && checkedCount === unitIds.length;
                      return (
                        <div key={unit.unit_code} className="p-2.5">
                          <label className="mb-1.5 flex items-center justify-between gap-2 bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800 cursor-pointer">
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={allUnitChecked}
                                onChange={() => toggleUnit(unitIds)}
                                className="h-4 w-4 accent-slate-900"
                              />
                              <span>
                                【{unit.semester}】{unit.unit_title}
                              </span>
                            </span>
                            <span className="text-[11px] font-medium text-slate-500">
                              已選 {checkedCount} / {unitIds.length}
                            </span>
                          </label>
                          <div className="grid grid-cols-1 gap-1 pl-4 sm:grid-cols-2">
                            {unit.sections.map((sec) => {
                              const checked = selectedSectionIds.includes(sec.id);
                              return (
                                <label
                                  key={sec.id}
                                  className={`flex items-center gap-2 border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                                    checked
                                      ? 'border-indigo-600 bg-indigo-50/70 font-semibold text-indigo-950'
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSection(sec.id)}
                                    className="h-4 w-4 accent-indigo-700 shrink-0"
                                  />
                                  <span className="border border-slate-300 bg-white px-1 font-mono text-[10px] font-bold text-slate-700">
                                    {sec.section_code}
                                  </span>
                                  <span className="truncate">{sec.section_title}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>

          {/* Step 3: 5 Graphic Style Cards */}
          <div>
            <label className="mb-2 block text-xs font-extrabold uppercase tracking-wide text-slate-700">
              3. 選擇講義美編版型（決定標題列、觀念框與例題的結構風格）
            </label>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {DOCUMENT_STYLE_THEME_LIST.map((preset) => {
                const active = styleTheme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setStyleTheme(preset.id)}
                    className={`flex flex-col justify-between border p-2.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-2 border-slate-900 bg-indigo-50/60 shadow-[3px_3px_0px_#0f172a]'
                        : 'border-slate-300 bg-white hover:border-slate-600'
                    }`}
                  >
                    <div>
                      <div
                        className="mb-2 flex h-7 w-full items-center justify-between border px-1.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: preset.swatchBg,
                          borderColor: preset.swatchBorder,
                          color: preset.swatchAccent,
                        }}
                      >
                        <span>題</span>
                        <span
                          className="h-2 w-6"
                          style={{ backgroundColor: preset.swatchAccent }}
                        />
                      </div>
                      <div className="text-xs font-extrabold text-slate-950">{preset.shortName}</div>
                    </div>
                    <div className="mt-1 text-[10px] leading-snug text-slate-500">{preset.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 4: Name, Paper Layout, Author Credit */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className="mb-1 block text-xs font-bold text-slate-700">講義／試卷名稱</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameEdited(true);
                }}
                placeholder="輸入講義或試卷標題"
                className="h-9 w-full border border-slate-300 px-3 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">紙張與欄數配置</label>
              <select
                value={layout}
                onChange={(e) => setLayout(e.target.value as LayoutPreset)}
                className="h-9 w-full border border-slate-300 bg-white px-2.5 text-sm focus:border-slate-900 focus:outline-none"
              >
                {LAYOUTS.map((l) => (
                  <option key={l} value={l}>
                    {LAYOUT_LABELS[l]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">教師／班系署名（選填）</label>
              <input
                type="text"
                value={authorCredit}
                onChange={(e) => setAuthorCredit(e.target.value)}
                placeholder="例如：群翊老師 編授"
                className="h-9 w-full border border-slate-300 px-3 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <span className="text-xs text-slate-500">
              {selectedSectionIds.length > 0
                ? `將鋪排 ${selectedSectionIds.length} 個章節的觀念、例題與基礎練習題（未勾選亦可進入空白編輯）`
                : '目前未勾選課綱章節，將建立空白講義供自由編輯'}
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>
                取消
              </Button>
              <Button type="submit" disabled={!name.trim() || submitting}>
                <Sparkles className="h-4 w-4" />
                {submitting ? '鋪排中…' : '開始鋪排講義 →'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
