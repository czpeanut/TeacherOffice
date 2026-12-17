import { useEffect, useMemo, useState } from 'react';
import {
  RECOMMENDED_PACKS_BY_SUBJECT,
  type DocumentStyleTheme,
  type LayoutPreset,
  type Subject,
  type SubjectPack,
} from '@lectern/model';
import { DOCUMENT_STYLE_THEME_LIST, EXAM_STYLE_THEME_LIST } from '@lectern/editor';
import {
  EXAM_TYPE_ORDER,
  EXAM_TYPE_TITLES,
  countExercisesByType,
  countOleqsUnitByType,
  fetchTextbookIndex,
  fetchTextbookModule,
  type ExerciseType,
  type OleqsBankUnitMeta,
  extensionShortTitle,
  unitSemesterLabel,
  type TextbookIndex,
  type TextbookSectionRef,
  type TextbookModule,
} from '@lectern/packs';
import { readBankPub, rememberBankPub, type BankAccess } from '../cloud/bankSource.js';
import type { StorageAdapter } from '@lectern/model';
import { PRACTICE_TYPE_LABELS, usePracticeHistory } from '../practice/usePracticeHistory.js';
import { Button, RollingTriangleLoader } from '@lectern/ui';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  BookOpen,
  PenLine,
  Search,
  Wand2,
  X,
} from 'lucide-react';
import { LAYOUT_LABELS } from '../labels.js';

export type DocMode = 'handout' | 'exam';
export type ExerciseLevel = 'basic' | 'intermediate' | 'advanced';

export interface CreateHandoutSubmitPayload {
  name: string;
  subject: Subject;
  enabledPacks: SubjectPack[];
  layout: LayoutPreset;
  styleTheme: DocumentStyleTheme;
  authorCredit: string;
  docMode: DocMode;
  /** 手工模式：直接建立空白文件 */
  manual: boolean;
  selectedSectionIds: string[];
  selectedModulePaths: string[];
  /** 講義：每個模組 id 要放入的觀念 */
  conceptIdsByModule?: Record<string, string[]>;
  includeExamples?: boolean;
  includeBasicExercises?: boolean;
  /** 練習題／試題教師版附完整詳解（預設只給簡答） */
  includeDetail?: boolean;
  /** 考卷：要放入的難度 */
  examLevels?: ExerciseLevel[];
  /** 考卷：各難度指定題數配比（選填） */
  examLevelCounts?: Partial<Record<ExerciseLevel, number>>;
  /** 考卷：各題型題數（0 = 不放） */
  examTypeCounts?: Partial<Record<ExerciseType, number>>;
  /** 考卷：個別章節（模組 id）排除的題型 */
  excludedTypesByModule?: Record<string, ExerciseType[]>;
  /** 考卷：勾選的歷屆段考題庫章節 id */
  bankUnitIds?: string[];
  /** 施測對象（班級名稱） */
  audience?: string;
  grade?: number;
  stage?: 'junior_high' | 'senior_high';
}

interface CreateProjectModalProps {
  /** null 代表關閉 */
  mode: DocMode | null;
  onClose: () => void;
  onCreate: (input: CreateHandoutSubmitPayload) => Promise<void>;
  /** 歷屆段考題庫（雲端，需登入） */
  bank?: BankAccess;
  /** 本機儲存（讀取班級練習紀錄） */
  storage?: StorageAdapter;
  /** 首頁預選的施測對象（空字串代表不選擇對象） */
  initialAudience?: string;
}

const GRADE_SHORT_LABELS: Record<number, string> = {
  7: '國七',
  8: '國八',
  9: '國九',
  10: '高一',
  11: '高二',
  12: '高三',
};

const ALL_PACKS: SubjectPack[] = ['math', 'science', 'chinese', 'english', 'social'];
const HANDOUT_LAYOUTS: LayoutPreset[] = ['handout', 'booklet', 'worksheet'];
const EXAM_LAYOUTS: Array<{ id: LayoutPreset; label: string; desc: string }> = [
  { id: 'exam-single', label: 'A4 單欄', desc: '隨堂小考、題目較長' },
  { id: 'exam-a4', label: 'A4 雙欄', desc: '一般小考、複習卷' },
  { id: 'exam-b4', label: 'B4 雙欄（橫式）', desc: '段考常用' },
];

const TYPE_SHORT: Record<ExerciseType, string> = {
  single_choice: '單選',
  multi_choice: '多選',
  fill_in: '填充',
  calculation: '計算',
  short_answer: '問答',
};

/** 預設題數（段考題庫可用題數很多，不能預設全放） */
const DEFAULT_TYPE_COUNTS: Record<ExerciseType, number> = {
  single_choice: 20,
  multi_choice: 5,
  fill_in: 10,
  calculation: 4,
  short_answer: 3,
};

const LEVEL_LABELS: Record<ExerciseLevel, string> = {
  basic: '基礎',
  intermediate: '進階',
  advanced: '挑戰',
};

const PREVIEW_BASE = './style-previews';

const SUBJECT_NAMES: Record<string, string> = {
  math: '數學',
  english: '英語',
  chinese: '國文',
  history: '歷史',
  geography: '地理',
  civics: '公民',
  biology: '生物',
  science: '理化',
  earth_science: '地球科學',
  physics: '物理',
  chemistry: '化學',
};

const bankUnitTypeCount = (u: OleqsBankUnitMeta, t: ExerciseType) => (u.n[t] ?? [0, 0, 0]).reduce((a, b) => a + b, 0);

/** 段考題庫章節分組標題：國中依學期與章，高中依冊別與主題 */
function bankGroupLabel(u: OleqsBankUnitMeta): string {
  if (u.lv === 'J') return `【${u.s === 2 ? '下' : '上'}】${u.ch || '其他'}`;
  return [u.book, u.ch].filter(Boolean).join('｜') || '其他';
}

function mapCurriculumSubjectToAppSubject(subKey: string): Subject {
  if (subKey === 'math' || subKey === 'chinese' || subKey === 'english') return subKey;
  if (['science', 'biology', 'physics', 'chemistry', 'earth_science'].includes(subKey)) return 'science';
  if (['social', 'history', 'geography', 'civics'].includes(subKey)) return 'social';
  return 'general';
}

function stripConceptPrefix(title: string): string {
  return title.replace(/^觀念\s*[\d一二三四五六七八九十百]+[：:]\s*/, '').trim();
}

type Step = 'mode' | 'scope' | 'style';

/** 未提供儲存時的空實作（只供練習紀錄 hook 使用） */
const NO_STORAGE = {
  listProjects: async () => [],
  loadChapter: async () => null,
} as unknown as StorageAdapter;

export function CreateProjectModal({ mode, onClose, onCreate, bank, storage, initialAudience = '' }: CreateProjectModalProps) {
  const bankReady = bank?.state === 'ready';
  const docMode: DocMode = mode ?? 'handout';
  const isExam = docMode === 'exam';
  const label = isExam ? '考卷' : '講義';

  const [step, setStep] = useState<Step>('mode');
  const [textbookIndex, setTextbookIndex] = useState<TextbookIndex | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<number>(8);
  const [selectedCurriculumSubject, setSelectedCurriculumSubject] = useState<string>('math');
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([]);
  const [sectionSearch, setSectionSearch] = useState('');

  const [modules, setModules] = useState<Record<string, TextbookModule | 'loading' | 'error'>>({});
  const [excludedConcepts, setExcludedConcepts] = useState<Record<string, true>>({});
  const [includeExamples, setIncludeExamples] = useState(true);
  const [includeBasicExercises, setIncludeBasicExercises] = useState(true);
  const [examLevels, setExamLevels] = useState<ExerciseLevel[]>(['basic', 'intermediate']);
  const [includeDetail, setIncludeDetail] = useState(false);
  /** 章節內排除的題型：key = 模組 id::題型 */
  const [excludedTypes, setExcludedTypes] = useState<Record<string, true>>({});
  /** 各題型想放的題數（null = 全部） */
  const [typeWanted, setTypeWanted] = useState<Partial<Record<ExerciseType, number>>>({});
  /** 考卷題目來源分頁：歷屆段考題庫／課本練習題 */
  const [examSource, setExamSource] = useState<'bank' | 'textbook'>(bankReady ? 'bank' : 'textbook');
  // 開啟精靈或登入狀態改變時，預設來源：可用時優先歷屆段考題
  useEffect(() => {
    if (mode) setExamSource(bankReady ? 'bank' : 'textbook');
  }, [mode, bankReady]);
  const [bankIndex, setBankIndex] = useState<Record<number, OleqsBankUnitMeta[] | 'loading' | { error: string }>>({});
  const [selectedPub, setSelectedPub] = useState('');
  const [selectedBankIds, setSelectedBankIds] = useState<string[]>([]);

  const [styleTheme, setStyleTheme] = useState<DocumentStyleTheme>('buxiban');
  const [layout, setLayout] = useState<LayoutPreset>('handout');
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [authorCredit, setAuthorCredit] = useState('');
  const [audience, setAudience] = useState('');
  const [debouncedAudience, setDebouncedAudience] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedAudience(audience.trim()), 300);
    return () => clearTimeout(t);
  }, [audience]);
  const practice = usePracticeHistory(storage ?? NO_STORAGE, storage && mode ? debouncedAudience : undefined);
  const [submitting, setSubmitting] = useState(false);

  // 每次開啟重設步驟
  useEffect(() => {
    if (!mode) return;
    setStep('mode');
    setLayout(mode === 'exam' ? 'exam-single' : 'handout');
    setNameEdited(false);
    setSubmitting(false);
    setAudience(initialAudience);
  }, [mode, initialAudience]);

  useEffect(() => {
    if (!mode || step !== 'scope' || textbookIndex) return;
    let cancelled = false;
    setLoadingIndex(true);
    fetchTextbookIndex()
      .then((idx) => {
        if (!cancelled) setTextbookIndex(idx);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingIndex(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, step, textbookIndex]);

  const gradeObj = useMemo(
    () => textbookIndex?.grades.find((g) => g.grade === selectedGrade) ?? textbookIndex?.grades[0] ?? null,
    [textbookIndex, selectedGrade],
  );
  const currentGrade = gradeObj?.grade ?? selectedGrade;
  const bankState = bankIndex[currentGrade];

  // 考卷：載入該年級的歷屆段考題庫章節清單
  useEffect(() => {
    if (!mode || !isExam || step !== 'scope' || !textbookIndex || !bank || !bankReady || bankIndex[currentGrade]) return;
    setBankIndex((prev) => ({ ...prev, [currentGrade]: 'loading' }));
    bank.source
      .index(currentGrade)
      .then((units) => setBankIndex((prev) => ({ ...prev, [currentGrade]: units })))
      .catch((err: unknown) =>
        setBankIndex((prev) => ({ ...prev, [currentGrade]: { error: err instanceof Error ? err.message : String(err) } })),
      );
  }, [mode, isExam, step, textbookIndex, bank, bankReady, bankIndex, currentGrade]);

  const bankUnitsForGrade = useMemo(() => (Array.isArray(bankState) ? bankState : []), [bankState]);

  /** 科目：課綱模組科目＋（考卷）段考題庫才有的科目 */
  const subjectOptions = useMemo(() => {
    const list = (gradeObj?.subjects ?? []).map((sub) => ({ subject: sub.subject, name: sub.subject_name }));
    if (isExam) {
      for (const u of bankUnitsForGrade) {
        if (!list.some((x) => x.subject === u.subj)) list.push({ subject: u.subj, name: SUBJECT_NAMES[u.subj] ?? u.subj });
      }
    }
    return list;
  }, [gradeObj, bankUnitsForGrade, isExam]);
  const subjectKey = subjectOptions.some((o) => o.subject === selectedCurriculumSubject)
    ? selectedCurriculumSubject
    : (subjectOptions[0]?.subject ?? '');
  const subjectName = subjectOptions.find((o) => o.subject === subjectKey)?.name ?? '';
  const subjectObj = useMemo(
    () => gradeObj?.subjects.find((sub) => sub.subject === subjectKey) ?? null,
    [gradeObj, subjectKey],
  );

  useEffect(() => {
    if (subjectKey && subjectKey !== selectedCurriculumSubject) setSelectedCurriculumSubject(subjectKey);
  }, [subjectKey, selectedCurriculumSubject]);

  // 換科目／年級時清空勾選
  useEffect(() => {
    setSelectedSectionIds([]);
    setSelectedBankIds([]);
  }, [subjectKey, currentGrade]);

  const bankUnits = useMemo(() => bankUnitsForGrade.filter((u) => u.subj === subjectKey), [bankUnitsForGrade, subjectKey]);
  /** 出版社依題數多寡排序（翰林通常最多） */
  const bankPubs = useMemo(() => {
    const totals = new Map<string, number>();
    for (const u of bankUnits) totals.set(u.pub, (totals.get(u.pub) ?? 0) + u.total);
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p);
  }, [bankUnits]);
  const rememberedPub = readBankPub(subjectKey);
  const effectivePub = bankPubs.includes(selectedPub)
    ? selectedPub
    : rememberedPub !== null && bankPubs.includes(rememberedPub)
      ? rememberedPub
      : (bankPubs[0] ?? '');
  const bankGroups = useMemo(() => {
    const q = sectionSearch.trim().toLowerCase();
    const groups: Array<{ label: string; units: OleqsBankUnitMeta[] }> = [];
    for (const u of bankUnits) {
      if (u.pub !== effectivePub) continue;
      if (q && !`${u.ch} ${u.book} ${u.code} ${u.title}`.toLowerCase().includes(q)) continue;
      const label = bankGroupLabel(u);
      let g = groups[groups.length - 1];
      if (!g || g.label !== label) {
        g = { label, units: [] };
        groups.push(g);
      }
      g.units.push(u);
    }
    return groups;
  }, [bankUnits, effectivePub, sectionSearch]);
  const checkedBank = useMemo(
    () => bankUnits.filter((u) => selectedBankIds.includes(u.id)),
    [bankUnits, selectedBankIds],
  );
  const bankLoading = isExam && bankReady && (bankState === undefined || bankState === 'loading');
  const bankError = bankState && typeof bankState === 'object' && !Array.isArray(bankState) ? bankState.error : null;
  const activeSource: 'bank' | 'textbook' =
    !isExam
      ? 'textbook'
      : examSource === 'bank' && (!bankReady || bankUnits.length > 0 || bankLoading || !subjectObj)
        ? 'bank'
        : 'textbook';

  /** 章節與其課外補充模組（補充以 section_code「補充」表示，同 id 只列一次） */
  const allSections = useMemo(() => {
    const out: TextbookSectionRef[] = [];
    const seen = new Set<string>();
    for (const u of subjectObj?.units ?? []) {
      for (const sec of u.sections) {
        if (!seen.has(sec.id)) {
          seen.add(sec.id);
          out.push(sec);
        }
        for (const ext of sec.extensions ?? []) {
          if (seen.has(ext.id)) continue;
          seen.add(ext.id);
          out.push({ id: ext.id, section_code: '補充', section_title: extensionShortTitle(ext.title), module_path: ext.module_path });
        }
      }
    }
    return out;
  }, [subjectObj]);
  const checkedSections = useMemo(
    () => allSections.filter((s) => selectedSectionIds.includes(s.id)),
    [allSections, selectedSectionIds],
  );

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

  // 勾選章節時載入該模組，以顯示觀念清單
  useEffect(() => {
    for (const sec of checkedSections) {
      if (modules[sec.module_path]) continue;
      setModules((prev) => ({ ...prev, [sec.module_path]: 'loading' }));
      fetchTextbookModule(sec.module_path)
        .then((m) => setModules((prev) => ({ ...prev, [sec.module_path]: m })))
        .catch(() => setModules((prev) => ({ ...prev, [sec.module_path]: 'error' })));
    }
  }, [checkedSections, modules]);

  const loadedChecked = checkedSections
    .map((s) => ({ sec: s, mod: modules[s.module_path] }))
    .filter((x): x is { sec: typeof x.sec; mod: TextbookModule } => typeof x.mod === 'object');

  const conceptKey = (modId: string, cId: string) => `${modId}::${cId}`;
  const selectedConceptCount = loadedChecked.reduce(
    (n, { mod }) => n + mod.concepts.filter((c) => !excludedConcepts[conceptKey(mod.id, c.concept_id)]).length,
    0,
  );
  const exampleCount = loadedChecked.reduce(
    (n, { mod }) =>
      n +
      mod.concepts
        .filter((c) => !excludedConcepts[conceptKey(mod.id, c.concept_id)])
        .reduce((k, c) => k + (c.worked_examples?.length ?? 0), 0),
    0,
  );
  const basicCount = loadedChecked.reduce((n, { mod }) => {
    const b = mod.exercises.filter((e) => e.level === 'basic').length;
    return n + (b > 0 ? b : Math.min(2, mod.exercises.length));
  }, 0);
  const levelCounts = (['basic', 'intermediate', 'advanced'] as ExerciseLevel[]).reduce(
    (acc, lv) => {
      acc[lv] =
        loadedChecked.reduce((n, { mod }) => n + mod.exercises.filter((e) => e.level === lv).length, 0) +
        checkedBank.reduce(
          (n, u) => n + Object.values(u.n).reduce((k, arr) => k + (arr?.[['basic', 'intermediate', 'advanced'].indexOf(lv)] ?? 0), 0),
          0,
        );
      return acc;
    },
    {} as Record<ExerciseLevel, number>,
  );
  const typeAvailable = EXAM_TYPE_ORDER.reduce(
    (acc, t) => {
      acc[t] = loadedChecked.reduce((n, { mod }) => {
        if (excludedTypes[`${mod.id}::${t}`]) return n;
        return n + countExercisesByType(mod, examLevels)[t];
      }, 0) +
        checkedBank.reduce(
          (n, u) => (excludedTypes[`oleqs-${u.id}::${t}`] ? n : n + countOleqsUnitByType(u, examLevels)[t]),
          0,
        );
      return acc;
    },
    {} as Record<ExerciseType, number>,
  );
  const typeCount = (t: ExerciseType) => Math.min(typeWanted[t] ?? DEFAULT_TYPE_COUNTS[t], typeAvailable[t]);
  const examQuestionCount = EXAM_TYPE_ORDER.reduce((n, t) => n + typeCount(t), 0);
  const stillLoading = checkedSections.some((s) => modules[s.module_path] === 'loading');

  // 自動命名
  useEffect(() => {
    if (nameEdited) return;
    const suffix = isExam ? '評量試卷' : '觀念講義';
    const picked = [
      ...checkedSections.map((sec) => `${sec.section_code} ${sec.section_title}`),
      ...checkedBank.map((u) => `${u.code} ${u.title}`),
    ];
    if (!subjectName || picked.length === 0) {
      setName(`未命名${label}`);
      return;
    }
    const g = GRADE_SHORT_LABELS[currentGrade] ?? `${currentGrade}年級`;
    const more = picked.length > 1 ? ` 等 ${picked.length} 節` : '';
    setName(`${g}${subjectName}｜${picked[0]}${more}${suffix}`);
  }, [nameEdited, currentGrade, subjectName, checkedSections, checkedBank, isExam, label]);

  if (!mode) return null;

  const toggleBankUnit = (id: string) =>
    setSelectedBankIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleSection = (id: string) =>
    setSelectedSectionIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleConcept = (modId: string, cId: string) =>
    setExcludedConcepts((prev) => {
      const k = conceptKey(modId, cId);
      const next = { ...prev };
      if (next[k]) delete next[k];
      else next[k] = true;
      return next;
    });

  const toggleLevel = (lv: ExerciseLevel) =>
    setExamLevels((prev) => (prev.includes(lv) ? prev.filter((x) => x !== lv) : [...prev, lv]));

  const submitManual = async () => {
    setSubmitting(true);
    try {
      await onCreate({
        name: `未命名${label}`,
        subject: 'general',
        enabledPacks: ALL_PACKS,
        layout: isExam ? 'exam-single' : 'handout',
        styleTheme: 'buxiban',
        authorCredit: '',
        docMode,
        manual: true,
        selectedSectionIds: [],
        selectedModulePaths: [],
      });
    } finally {
      setSubmitting(false);
    }
  };

  const submitAssisted = async () => {
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const appSubject = mapCurriculumSubjectToAppSubject(subjectKey || 'general');
      const conceptIdsByModule: Record<string, string[]> = {};
      for (const { mod } of loadedChecked) {
        conceptIdsByModule[mod.id] = mod.concepts
          .filter((c) => !excludedConcepts[conceptKey(mod.id, c.concept_id)])
          .map((c) => c.concept_id);
      }
      await onCreate({
        name: name.trim(),
        subject: appSubject,
        enabledPacks: RECOMMENDED_PACKS_BY_SUBJECT[appSubject],
        layout,
        styleTheme,
        authorCredit: authorCredit.trim(),
        docMode,
        manual: false,
        selectedSectionIds,
        selectedModulePaths: checkedSections.map((s) => s.module_path),
        conceptIdsByModule,
        includeExamples,
        includeBasicExercises,
        includeDetail,
        examLevels,
        examTypeCounts: Object.fromEntries(EXAM_TYPE_ORDER.map((t) => [t, typeCount(t)])),
        excludedTypesByModule: Object.fromEntries(
          [...loadedChecked.map(({ mod }) => mod.id), ...checkedBank.map((u) => `oleqs-${u.id}`)].map((id) => [
            id,
            EXAM_TYPE_ORDER.filter((t) => excludedTypes[`${id}::${t}`]),
          ]),
        ),
        bankUnitIds: isExam ? checkedBank.map((u) => u.id) : [],
        audience: audience.trim() || undefined,
        grade: currentGrade,
        stage: gradeObj?.stage ?? (selectedGrade >= 10 ? 'senior_high' : 'junior_high'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const scopeReady =
    checkedSections.length + (isExam ? checkedBank.length : 0) > 0 &&
    !stillLoading &&
    (isExam ? examQuestionCount > 0 : selectedConceptCount > 0 || (includeBasicExercises && basicCount > 0));

  const steps: Array<{ id: Step; label: string }> = [
    { id: 'mode', label: '建立方式' },
    { id: 'scope', label: isExam ? '範圍與難度' : '範圍與觀念' },
    { id: 'style', label: isExam ? '考卷樣式' : '講義樣式' },
  ];
  const stepIndex = steps.findIndex((s) => s.id === step);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-4 lectern-enter"
      data-create-modal={docMode}
    >
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col border-2 border-slate-900 bg-white shadow-[10px_10px_0px_#0f172a]">
        <div className="h-1.5 w-full shrink-0 lectern-gradient-bar" />

        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-300 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            {isExam ? (
              <FileText className="h-5 w-5 shrink-0 text-[#12766e]" />
            ) : (
              <BookOpen className="h-5 w-5 shrink-0 text-[#12766e]" />
            )}
            <h2 className="text-base font-extrabold text-slate-950">新增{label}</h2>
            <ol className="hidden items-center gap-1 sm:flex">
              {steps.map((s, i) => (
                <li key={s.id} className="flex items-center gap-1 text-xs">
                  {i > 0 && <span className="h-px w-4 bg-slate-300" />}
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center border text-[11px] font-bold ${
                      i < stepIndex
                        ? 'border-[#12766e] bg-[#12766e] text-white'
                        : i === stepIndex
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 text-slate-400'
                    }`}
                  >
                    {i < stepIndex ? <Check className="h-3 w-3" /> : i + 1}
                  </span>
                  <span className={i === stepIndex ? 'font-bold text-slate-900' : 'text-slate-500'}>{s.label}</span>
                </li>
              ))}
            </ol>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center border border-slate-300 text-slate-600 hover:border-slate-900 hover:text-slate-950 cursor-pointer"
            aria-label="關閉"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {step === 'mode' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <button
                type="button"
                disabled={submitting}
                onClick={submitManual}
                data-create-manual=""
                className="group flex flex-col items-start gap-3 border-2 border-slate-300 bg-white p-6 text-left transition-all hover:border-slate-900 hover:shadow-[5px_5px_0px_#0f172a] cursor-pointer disabled:opacity-60"
              >
                <PenLine className="h-8 w-8 text-slate-700" />
                <div>
                  <div className="text-lg font-extrabold text-slate-950">手工模式</div>
                  <div className="mt-1 text-sm text-slate-600">
                    {isExam ? '空白考卷（含抬頭與座號欄），直接進入編輯頁自行出題。' : '空白講義，直接進入編輯頁自由排版。'}
                  </div>
                </div>
                <span className="mt-auto inline-flex items-center gap-1 text-sm font-bold text-slate-900">
                  {submitting ? '建立中…' : '直接開始'} <ArrowRight className="h-4 w-4" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => setStep('scope')}
                data-create-assisted=""
                className="group flex flex-col items-start gap-3 border-2 border-[#12766e] bg-[#12766e]/5 p-6 text-left transition-all hover:shadow-[5px_5px_0px_#12766e] cursor-pointer"
              >
                <Wand2 className="h-8 w-8 text-[#12766e]" />
                <div>
                  <div className="text-lg font-extrabold text-slate-950">自動輔助模式</div>
                  <div className="mt-1 text-sm text-slate-600">
                    {isExam
                      ? '選章節範圍與難度，系統依題型分大題自動組卷。'
                      : '選章節與要放入的觀念、例題，挑好樣式後自動鋪排。'}
                  </div>
                </div>
                <span className="mt-auto inline-flex items-center gap-1 text-sm font-bold text-[#12766e]">
                  下一步：選擇範圍 <ArrowRight className="h-4 w-4" />
                </span>
              </button>
            </div>
          )}

          {step === 'scope' &&
            (loadingIndex || !textbookIndex ? (
              loadingIndex ? (
                <RollingTriangleLoader compact label="載入課綱章節清單…" />
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">無法載入課綱章節清單，請確認網路後重試，或改用手工模式。</div>
              )
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-bold text-slate-600">年級</span>
                  {textbookIndex.grades.map((g) => (
                    <button
                      key={g.grade}
                      type="button"
                      onClick={() => setSelectedGrade(g.grade)}
                      className={`border px-3 py-1 text-xs font-bold cursor-pointer ${
                        g.grade === gradeObj?.grade
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {GRADE_SHORT_LABELS[g.grade] ?? `${g.grade}年級`}
                    </button>
                  ))}
                  <span className="ml-3 mr-1 text-xs font-bold text-slate-600">科目</span>
                  {subjectOptions.map((sub) => (
                    <button
                      key={sub.subject}
                      type="button"
                      onClick={() => setSelectedCurriculumSubject(sub.subject)}
                      data-subject={sub.subject}
                      className={`border px-3 py-1 text-xs font-bold cursor-pointer ${
                        sub.subject === subjectKey
                          ? 'border-[#12766e] bg-[#12766e] text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {sub.name}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                  {/* 左：章節 */}
                  <div className="flex min-h-0 flex-col border border-slate-300">
                    {isExam && (
                      <div className="grid grid-cols-2 border-b border-slate-300 text-xs font-bold">
                        {([
                          [
                            'bank',
                            `歷屆段考題${bank?.state === 'beta' ? '（暫未開放）' : !bankReady ? '（需登入）' : checkedBank.length ? `（已選 ${checkedBank.length}）` : ''}`,
                          ],
                          ['textbook', `課本練習題${checkedSections.length ? `（已選 ${checkedSections.length}）` : ''}`],
                        ] as const).map(([id, text]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setExamSource(id)}
                            data-exam-source={id}
                            className={`px-2 py-2 cursor-pointer ${
                              activeSource === id ? 'bg-[#12766e] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {text}
                          </button>
                        ))}
                      </div>
                    )}
                    {activeSource === 'bank' && bankPubs.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 px-2 py-1.5">
                        <span className="text-[11px] font-bold text-slate-600">版本</span>
                        {bankPubs.map((p) => (
                          <button
                            key={p || 'std'}
                            type="button"
                            onClick={() => {
                              setSelectedPub(p);
                              rememberBankPub(subjectKey, p);
                            }}
                            data-bank-pub={p}
                            className={`border px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                              p === effectivePub
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
                            }`}
                          >
                            {p || '通用'}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="relative border-b border-slate-200 p-2">
                      <Search className="pointer-events-none absolute left-4 top-4 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={sectionSearch}
                        onChange={(e) => setSectionSearch(e.target.value)}
                        placeholder="搜尋章節（例：1-1、畢氏定理）"
                        className="h-8 w-full border border-slate-300 bg-white pl-8 pr-3 text-xs focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    {activeSource === 'bank' ? (
                      <div className="max-h-[46vh] overflow-y-auto divide-y divide-slate-100">
                        {bank?.state === 'beta' ? (
                          <div className="space-y-2 p-6 text-center text-xs text-slate-600" data-bank-beta="">
                            <p className="font-bold text-slate-900">開發中，暫未開放</p>
                            <p>歷屆段考題目前僅開放內測帳號。</p>
                            <p className="text-[10px] text-slate-400">可以改用「課本練習題」組卷。</p>
                          </div>
                        ) : !bankReady ? (
                          <div className="space-y-3 p-6 text-center text-xs text-slate-600" data-bank-login="">
                            <p className="font-bold text-slate-900">歷屆段考題需登入後使用</p>
                            <p>
                              題目與附圖存在雲端，登入並同意雲端條款後依所選章節抽題。
                              {bank?.state === 'consent' ? '你已登入，請在雲端面板完成同意條款。' : ''}
                            </p>
                            {bank?.state === 'loading' ? (
                              <RollingTriangleLoader compact label="確認登入狀態…" />
                            ) : (
                              <button
                                type="button"
                                onClick={() => bank?.onLogin()}
                                className="cursor-pointer bg-[#12766e] px-4 py-2 text-xs font-bold text-white hover:bg-[#0f5f59]"
                              >
                                {bank?.state === 'consent' ? '開啟雲端面板' : '登入（Google）'}
                              </button>
                            )}
                            <p className="text-[10px] text-slate-400">也可以改用「課本練習題」，不需登入。</p>
                          </div>
                        ) : bankLoading ? (
                          <RollingTriangleLoader compact label="載入段考題庫…" />
                        ) : bankError ? (
                          <div className="p-6 text-center text-xs text-slate-500">{bankError}</div>
                        ) : bankGroups.length === 0 ? (
                          <div className="p-6 text-center text-xs text-slate-500">
                            {bankUnits.length === 0 ? '此年級科目尚無段考題。' : '沒有符合搜尋的章節。'}
                          </div>
                        ) : (
                          bankGroups.map((group) => (
                            <div key={group.label} className="p-2">
                              <div className="mb-1 bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">{group.label}</div>
                              {group.units.map((u) => {
                                const checked = selectedBankIds.includes(u.id);
                                return (
                                  <label
                                    key={u.id}
                                    className={`mb-0.5 flex items-center gap-2 border px-2 py-1.5 text-xs cursor-pointer ${
                                      checked
                                        ? 'border-[#12766e] bg-[#12766e]/10 font-semibold text-slate-950'
                                        : 'border-transparent text-slate-700 hover:border-slate-300'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleBankUnit(u.id)}
                                      className="h-4 w-4 shrink-0 accent-[#12766e]"
                                      data-bank-unit={u.code}
                                    />
                                    <span className="shrink-0 font-mono text-[10px] font-bold text-slate-500">{u.code}</span>
                                    <span className="truncate">{u.title}</span>
                                    <span className="ml-auto shrink-0 text-[10px] text-slate-400">{u.total} 題</span>
                                  </label>
                                );
                              })}
                            </div>
                          ))
                        )}
                      </div>
                    ) : !subjectObj ? (
                      <div className="p-6 text-center text-xs text-slate-500">此科目目前只有歷屆段考題。</div>
                    ) : (
                    <div className="max-h-[46vh] overflow-y-auto divide-y divide-slate-100">
                      {filteredUnits.map((unit) => (
                        <div key={unit.unit_code} className="p-2">
                          <div className="mb-1 bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">
                            【{unitSemesterLabel(unit)}】{unit.unit_title}
                          </div>
                          {unit.sections.map((sec) => {
                            const checked = selectedSectionIds.includes(sec.id);
                            return [
                              <label
                                key={sec.id}
                                className={`mb-0.5 flex items-center gap-2 border px-2 py-1.5 text-xs cursor-pointer ${
                                  checked
                                    ? 'border-[#12766e] bg-[#12766e]/10 font-semibold text-slate-950'
                                    : 'border-transparent text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSection(sec.id)}
                                  className="h-4 w-4 shrink-0 accent-[#12766e]"
                                  data-section-code={sec.section_code}
                                />
                                <span className="font-mono text-[10px] font-bold text-slate-500">{sec.section_code}</span>
                                <span className="truncate">{sec.section_title}</span>
                              </label>,
                              ...(sec.extensions ?? []).map((ext) => {
                                const extChecked = selectedSectionIds.includes(ext.id);
                                return (
                                  <label
                                    key={`${sec.id}-${ext.id}`}
                                    className={`mb-0.5 ml-6 flex items-center gap-2 border px-2 py-1 text-[11px] cursor-pointer ${
                                      extChecked
                                        ? 'border-[#12766e] bg-[#12766e]/10 font-semibold text-slate-950'
                                        : 'border-transparent text-slate-600 hover:border-slate-300'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={extChecked}
                                      onChange={() => toggleSection(ext.id)}
                                      className="h-3.5 w-3.5 shrink-0 accent-[#12766e]"
                                      data-extension-id={ext.id}
                                    />
                                    <span className="shrink-0 border border-slate-400 px-1 text-[10px] font-bold text-slate-600">課外補充</span>
                                    <span className="truncate">{extensionShortTitle(ext.title)}</span>
                                  </label>
                                );
                              }),
                            ];
                          })}
                        </div>
                      ))}
                    </div>
                    )}
                    {activeSource === 'bank' && bankUnits.length > 0 && (
                      <div className="border-t border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px] leading-snug text-slate-500">
                        各校歷屆段考題，已排除附圖題與題組。
                      </div>
                    )}
                  </div>

                  {/* 右：觀念／難度 */}
                  <div className="flex min-h-0 flex-col border border-slate-300 bg-slate-50">
                    <div className="border-b border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-slate-800">
                      {isExam ? '已選範圍的題目' : '要放入的觀念'}
                    </div>
                    <div className="max-h-[38vh] flex-1 overflow-y-auto p-2">
                      {checkedSections.length === 0 && (!isExam || checkedBank.length === 0) ? (
                        <div className="p-6 text-center text-xs text-slate-400">從左側勾選章節</div>
                      ) : (
                        <>
                        {isExam &&
                          checkedBank.map((u) => (
                            <div key={u.id} className="mb-2 border border-slate-200 bg-white p-2">
                              <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-900">
                                <span className="shrink-0 border border-slate-400 px-1 text-[10px] font-bold text-slate-600">段考</span>
                                <span className="truncate">
                                  {u.pub ? `${u.pub} ` : ''}
                                  {u.code} {u.title}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5 text-[11px]">
                                {EXAM_TYPE_ORDER.map((t) => {
                                  if (bankUnitTypeCount(u, t) === 0) return null;
                                  const n = countOleqsUnitByType(u, examLevels)[t];
                                  const key = `oleqs-${u.id}::${t}`;
                                  const on = !excludedTypes[key];
                                  return (
                                    <label
                                      key={t}
                                      className={`flex items-center gap-1 border px-1.5 py-0.5 cursor-pointer ${
                                        on && n > 0 ? 'border-[#12766e] bg-[#12766e]/10 text-slate-900' : 'border-slate-200 text-slate-400'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={on}
                                        onChange={() =>
                                          setExcludedTypes((prev) => {
                                            const next = { ...prev };
                                            if (next[key]) delete next[key];
                                            else next[key] = true;
                                            return next;
                                          })
                                        }
                                        className="h-3 w-3 accent-[#12766e]"
                                      />
                                      {TYPE_SHORT[t]} {n}
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        {checkedSections.map((sec) => {
                          const m = modules[sec.module_path];
                          return (
                            <div key={sec.id} className="mb-2 border border-slate-200 bg-white p-2">
                              <div className="mb-1 text-xs font-bold text-slate-900">
                                {sec.section_code} {sec.section_title}
                              </div>
                              {m === 'loading' || !m ? (
                                <RollingTriangleLoader compact label="載入觀念…" />
                              ) : m === 'error' ? (
                                <div className="text-xs text-rose-600">載入失敗</div>
                              ) : isExam ? (
                                <div className="flex flex-wrap gap-1.5 text-[11px]">
                                  {EXAM_TYPE_ORDER.map((t) => {
                                    const n = countExercisesByType(m, examLevels)[t];
                                    if (m.exercises.every((e) => e.type !== t)) return null;
                                    const key = `${m.id}::${t}`;
                                    const on = !excludedTypes[key];
                                    return (
                                      <label
                                        key={t}
                                        className={`flex items-center gap-1 border px-1.5 py-0.5 cursor-pointer ${
                                          on && n > 0 ? 'border-[#12766e] bg-[#12766e]/10 text-slate-900' : 'border-slate-200 text-slate-400'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={on}
                                          onChange={() =>
                                            setExcludedTypes((prev) => {
                                              const next = { ...prev };
                                              if (next[key]) delete next[key];
                                              else next[key] = true;
                                              return next;
                                            })
                                          }
                                          className="h-3 w-3 accent-[#12766e]"
                                          data-section-type={`${sec.section_code}:${t}`}
                                        />
                                        {TYPE_SHORT[t]} {n}
                                      </label>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="space-y-0.5">
                                  {m.concepts.map((c) => {
                                    const on = !excludedConcepts[conceptKey(m.id, c.concept_id)];
                                    const exN = c.worked_examples?.length ?? 0;
                                    return (
                                      <label key={c.concept_id} className="flex items-start gap-2 px-1 py-0.5 text-xs cursor-pointer hover:bg-slate-50">
                                        <input
                                          type="checkbox"
                                          checked={on}
                                          onChange={() => toggleConcept(m.id, c.concept_id)}
                                          className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#12766e]"
                                          data-concept-id={c.concept_id}
                                        />
                                        <span className={on ? 'text-slate-900' : 'text-slate-400 line-through'}>
                                          {stripConceptPrefix(c.title)}
                                        </span>
                                        {exN > 0 && <span className="ml-auto shrink-0 text-[10px] text-slate-400">例題 {exN}</span>}
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        </>
                      )}
                    </div>
                    <div className="space-y-1.5 border-t border-slate-200 bg-white p-3">
                      {isExam ? (
                        <>
                          <div className="text-xs font-bold text-slate-700">放入難度</div>
                          <div className="flex flex-wrap gap-2">
                            {(['basic', 'intermediate', 'advanced'] as ExerciseLevel[]).map((lv) => (
                              <label
                                key={lv}
                                className={`flex items-center gap-1.5 border px-2.5 py-1 text-xs cursor-pointer ${
                                  examLevels.includes(lv) ? 'border-[#12766e] bg-[#12766e]/10 font-bold' : 'border-slate-300'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={examLevels.includes(lv)}
                                  onChange={() => toggleLevel(lv)}
                                  className="h-3.5 w-3.5 accent-[#12766e]"
                                  data-level={lv}
                                />
                                {LEVEL_LABELS[lv]}（{levelCounts[lv]}）
                              </label>
                            ))}
                          </div>
                          <div className="pt-1 text-xs font-bold text-slate-700">題型與題數</div>
                          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                            {EXAM_TYPE_ORDER.map((t) => {
                              const avail = typeAvailable[t];
                              const n = typeCount(t);
                              const on = n > 0;
                              return (
                                <div
                                  key={t}
                                  className={`flex items-center gap-2 border px-2 py-1 text-xs ${
                                    avail === 0 ? 'border-slate-200 text-slate-400' : on ? 'border-[#12766e]' : 'border-slate-300'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={on}
                                    disabled={avail === 0}
                                    onChange={(e) =>
                                      setTypeWanted((prev) => ({ ...prev, [t]: e.target.checked ? Math.min(avail, DEFAULT_TYPE_COUNTS[t]) : 0 }))
                                    }
                                    className="h-3.5 w-3.5 accent-[#12766e]"
                                    data-type-toggle={t}
                                  />
                                  <span className="flex-1">{EXAM_TYPE_TITLES[t]}</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={avail}
                                    value={n}
                                    disabled={avail === 0}
                                    onChange={(e) =>
                                      setTypeWanted((prev) => ({
                                        ...prev,
                                        [t]: Math.max(0, Math.min(avail, Number(e.target.value) || 0)),
                                      }))
                                    }
                                    className="h-6 w-12 border border-slate-300 px-1 text-right focus:border-slate-900 focus:outline-none disabled:bg-slate-50"
                                    data-type-count={t}
                                  />
                                  <span className="w-10 text-slate-400">/ {avail}</span>
                                </div>
                              );
                            })}
                          </div>
                          <label className="flex items-center gap-2 pt-1 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={includeDetail}
                              onChange={(e) => setIncludeDetail(e.target.checked)}
                              className="h-4 w-4 accent-[#12766e]"
                              data-include-detail=""
                            />
                            教師版附完整詳解（不勾選時教師版只顯示簡答）
                          </label>
                          <div className="text-xs font-bold text-[#12766e]">共 {examQuestionCount} 題</div>
                        </>
                      ) : (
                        <>
                          <label className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={includeExamples}
                              onChange={(e) => setIncludeExamples(e.target.checked)}
                              className="h-4 w-4 accent-[#12766e]"
                              data-include-examples=""
                            />
                            加入觀念例題（{exampleCount} 題）
                          </label>
                          <label className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={includeBasicExercises}
                              onChange={(e) => setIncludeBasicExercises(e.target.checked)}
                              className="h-4 w-4 accent-[#12766e]"
                              data-include-basic=""
                            />
                            加入基礎練習題（{basicCount} 題）
                          </label>
                          <label className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={includeDetail}
                              onChange={(e) => setIncludeDetail(e.target.checked)}
                              className="h-4 w-4 accent-[#12766e]"
                              data-include-detail=""
                            />
                            教師版附完整詳解（不勾選時例題與練習題只顯示簡答）
                          </label>
                          <div className="text-xs text-slate-500">已選 {selectedConceptCount} 個觀念</div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}

          {step === 'style' && (
            <div className="space-y-4">
              {isExam ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-700">紙張與欄數</span>
                    {EXAM_LAYOUTS.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setLayout(l.id)}
                        data-exam-layout={l.id}
                        className={`border px-3 py-1.5 text-left text-xs cursor-pointer ${
                          layout === l.id
                            ? 'border-[#12766e] bg-[#12766e] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:border-slate-600'
                        }`}
                      >
                        <span className="font-bold">{l.label}</span>
                        <span className={`ml-1.5 ${layout === l.id ? 'text-white/80' : 'text-slate-400'}`}>{l.desc}</span>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {EXAM_STYLE_THEME_LIST.map((preset) => (
                      <PreviewCard
                        key={preset.id}
                        active={styleTheme === preset.id}
                        onClick={() => setStyleTheme(preset.id)}
                        src={`${PREVIEW_BASE}/exam-${preset.id}.jpg`}
                        title={preset.shortName}
                        desc={preset.desc}
                        dataId={preset.id}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {DOCUMENT_STYLE_THEME_LIST.map((preset) => (
                    <PreviewCard
                      key={preset.id}
                      active={styleTheme === preset.id}
                      onClick={() => setStyleTheme(preset.id)}
                      src={`${PREVIEW_BASE}/handout-${preset.id}.jpg`}
                      title={preset.shortName}
                      desc={preset.desc}
                      dataId={preset.id}
                    />
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className={isExam ? 'sm:col-span-2' : ''}>
                  <label className="mb-1 block text-xs font-bold text-slate-700">{label}名稱</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setNameEdited(true);
                    }}
                    className="h-9 w-full border border-slate-300 px-3 text-sm focus:border-slate-900 focus:outline-none"
                    data-create-name=""
                  />
                </div>
                {!isExam && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">紙張</label>
                    <select
                      value={layout}
                      onChange={(e) => setLayout(e.target.value as LayoutPreset)}
                      className="h-9 w-full border border-slate-300 bg-white px-2.5 text-sm focus:border-slate-900 focus:outline-none"
                    >
                      {HANDOUT_LAYOUTS.map((l) => (
                        <option key={l} value={l}>
                          {LAYOUT_LABELS[l]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">署名（選填）</label>
                  <input
                    type="text"
                    value={authorCredit}
                    onChange={(e) => setAuthorCredit(e.target.value)}
                    placeholder="例如：王老師 編"
                    className="h-9 w-full border border-slate-300 px-3 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="border border-slate-300 bg-slate-50 p-3" data-create-audience-block="">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-slate-700">施測對象（選填）</label>
                  {audience.trim() && (
                    <button
                      type="button"
                      onClick={() => setAudience('')}
                      className="text-[11px] font-medium text-slate-500 underline hover:text-slate-900 cursor-pointer"
                    >
                      改為不選擇對象
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  list="pageout-create-audience"
                  value={audience}
                  maxLength={40}
                  onChange={(e) => setAudience(e.target.value)}
                  placeholder="留空即不選擇對象；或輸入班級名稱，例如：801、九年三班"
                  className="h-9 w-full border border-slate-300 bg-white px-3 text-sm focus:border-slate-900 focus:outline-none"
                  data-create-audience=""
                />
                <datalist id="pageout-create-audience">
                  {practice.audiences.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600" data-create-practice="">
                  {practice.summary && practice.summary.documentCount > 0
                    ? `${practice.summary.audience} 已寫過 ${practice.summary.documentCount} 份、${practice.summary.questionCount} 題（${Object.entries(
                        practice.summary.typeCounts,
                      )
                        .sort((a, b) => b[1] - a[1])
                        .map(([t, n]) => `${PRACTICE_TYPE_LABELS[t] ?? t} ${n}`)
                        .join('、')}）；最近一次：${practice.summary.documents[0]?.projectName ?? ''}。建立後，右側題庫會標示此班寫過的題目，可篩選「未練習過」或「重複練習」。`
                    : audience.trim()
                      ? `${audience.trim()} 目前沒有練習紀錄，這份${label}會成為第一筆。`
                      : '記錄班級寫過的題型與題目，下次出題時提示重複練習。只記班級，不記學生個資。'}
                </p>
              </div>
            </div>
          )}
        </div>

        {step !== 'mode' && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-300 px-4 py-3 sm:px-5">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep(step === 'style' ? 'scope' : 'mode')}
            >
              <ArrowLeft className="h-4 w-4" /> 上一步
            </Button>
            {step === 'scope' ? (
              <Button type="button" disabled={!scopeReady} onClick={() => setStep('style')} data-create-next="">
                下一步：{isExam ? '考卷樣式' : '選擇樣式'} <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button type="button" disabled={!name.trim() || submitting} onClick={submitAssisted} data-create-submit="">
                {submitting ? '建立中…' : `建立${label}並開始編輯`} <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PreviewCard({
  active,
  onClick,
  src,
  title,
  desc,
  dataId,
}: {
  active: boolean;
  onClick: () => void;
  src: string;
  title: string;
  desc: string;
  dataId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-style-card={dataId}
      className={`flex flex-col border-2 bg-white text-left transition-all cursor-pointer ${
        active ? 'border-[#12766e] shadow-[4px_4px_0px_#12766e]' : 'border-slate-200 hover:border-slate-500'
      }`}
    >
      <div className="border-b border-slate-200 bg-slate-100 p-1.5">
        <img src={src} alt={`${title} 預覽`} loading="lazy" className="block w-full border border-slate-300 bg-white" />
      </div>
      <div className="flex items-start gap-1.5 p-2">
        <span
          className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center border ${
            active ? 'border-[#12766e] bg-[#12766e] text-white' : 'border-slate-300'
          }`}
        >
          {active && <Check className="h-3 w-3" />}
        </span>
        <div>
          <div className="text-xs font-extrabold text-slate-950">{title}</div>
          <div className="mt-0.5 text-[10px] leading-snug text-slate-500">{desc}</div>
        </div>
      </div>
    </button>
  );
}
