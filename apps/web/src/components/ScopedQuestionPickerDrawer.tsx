import { useEffect, useMemo, useState } from 'react';
import type { ProjectMeta } from '@lectern/model';
import { renderMathToHtml } from '@lectern/math';
import {
  extractScopedPickerQuestions,
  inlineOleqsFigures,
  OLEQS_IMAGE_SCHEME,
  fetchTextbookIndex,
  fetchTextbookModule,
  oleqsResultToModules,
  parseStemWithInlineMath,
  suggestOleqsUnitsForSections,
  type PracticeSummary,
  QuestionBankStore,
  type OleqsBankUnitMeta,
  type QuestionDifficultyLevel,
  type ScopedPickerQuestion,
  type TextbookIndex,
  type TextbookModule,
} from '@lectern/packs';
import { Button, RollingTriangleLoader } from '@lectern/ui';
import { BookPlus, Check, ChevronDown, ChevronUp, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { SUBJECT_LABELS } from '../labels.js';
import { readBankPub, rememberBankPub, type BankAccess } from '../cloud/bankSource.js';
import { PRACTICE_TYPE_LABELS, formatPracticeDate } from '../practice/usePracticeHistory.js';

const BANK_PAGE = 40;

/** 段考附圖縮圖：只在顯示時向雲端取圖 */
function BankFigure({ src, bank }: { src: string; bank?: BankAccess }) {
  const [url, setUrl] = useState<string | null>(src.startsWith(OLEQS_IMAGE_SCHEME) ? null : src);
  useEffect(() => {
    if (!src.startsWith(OLEQS_IMAGE_SCHEME) || !bank) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    bank.source
      .image(src.slice(OLEQS_IMAGE_SCHEME.length))
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, bank]);
  return url ? (
    <img src={url} alt="附圖" className="max-h-28 max-w-[60%] border border-slate-200 bg-white" />
  ) : (
    <div className="flex h-16 w-24 items-center justify-center border border-dashed border-slate-300 text-[10px] text-slate-400">
      附圖
    </div>
  );
}

export interface ScopedQuestionPickerDrawerProps {
  project: ProjectMeta;
  defaultAs: 'exercise' | 'example';
  existingNodeIds: Set<string>;
  onInsertNodes: (nodes: Array<Record<string, unknown>>) => void;
  onUpdateSelectedSections?: (sectionIds: string[]) => void;
  onClose: () => void;
  /** 歷屆段考題庫（雲端，需登入） */
  bank?: BankAccess;
  /** 施測對象（班級）過去寫過的題目彙整 */
  practice?: PracticeSummary | null;
  /** 修改施測對象（班級名稱） */
  onUpdateAudience?: (audience: string) => void;
  /** 段考題庫章節勾選變更時回存專案 */
  onUpdateBankUnits?: (unitIds: string[]) => void;
  /** 既有施測對象清單（供選單） */
  audienceOptions?: string[];
}

const BANK_SUBJECT_NAMES: Record<string, string> = {
  math: '數學',
  english: '英語',
  chinese: '國文',
  history: '歷史',
  geography: '地理',
  civics: '公民',
  biology: '生物',
  science: '理化',
  earth_science: '地科',
  physics: '物理',
  chemistry: '化學',
};

const DIFFICULTY_META: Array<{ id: 'all' | QuestionDifficultyLevel; label: string }> = [
  { id: 'all', label: '全部難度' },
  { id: 'basic', label: '基礎' },
  { id: 'intermediate', label: '進階' },
  { id: 'advanced', label: '挑戰' },
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderRichStemToHtml(raw: string): string {
  const normalized = raw.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => {
    return renderMathToHtml(tex.trim(), { displayMode: false });
  });
  const boldTokens = normalized.split(/(\*\*[^*]+\*\*)/g);
  return boldTokens
    .map((tok) => {
      if (!tok) return '';
      const isBold = tok.startsWith('**') && tok.endsWith('**') && tok.length > 4;
      const body = isBold ? tok.slice(2, -2) : tok;
      const inlineNodes = parseStemWithInlineMath(body);
      const html = inlineNodes
        .map((n) => {
          if (n.type === 'mathInline') {
            const latex = String((n.attrs as { latex?: string } | undefined)?.latex ?? '');
            return renderMathToHtml(latex, { displayMode: false });
          }
          return escapeHtml(String(n.text ?? ''))
            .replace(/&lt;(\/?)(u|ins|b|strong|i|em)&gt;/g, '<$1$2>')
            .replace(/&lt;br\s*\/?&gt;/g, ' ');
        })
        .join('');
      return isBold ? `<strong class="font-bold text-slate-950">${html}</strong>` : html;
    })
    .join('');
}

function matchesProjectSubject(moduleSubject: string, projectSubject: ProjectMeta['subject']): boolean {
  if (projectSubject === 'general') return true;
  if (projectSubject === 'math' || projectSubject === 'chinese' || projectSubject === 'english') {
    return moduleSubject === projectSubject;
  }
  if (projectSubject === 'science') {
    return ['science', 'biology', 'physics', 'chemistry', 'earth_science'].includes(moduleSubject);
  }
  if (projectSubject === 'social') {
    return ['social', 'history', 'geography', 'civics'].includes(moduleSubject);
  }
  return false;
}

function cloneNodeWithFreshId(node: Record<string, unknown>, suffixPrefix: string): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(node)) as Record<string, unknown>;
  const attrs = (cloned.attrs as Record<string, unknown> | undefined) ?? {};
  const oldId = typeof attrs.id === 'string' && attrs.id ? attrs.id : suffixPrefix;
  cloned.attrs = {
    ...attrs,
    id: `${oldId}-${Math.random().toString(36).slice(2, 6)}`,
  };
  return cloned;
}

export function ScopedQuestionPickerDrawer({
  project,
  defaultAs,
  existingNodeIds,
  onInsertNodes,
  onUpdateSelectedSections,
  onClose,
  bank,
  practice,
  onUpdateAudience,
  onUpdateBankUnits,
  audienceOptions = [],
}: ScopedQuestionPickerDrawerProps) {
  const bankReady = bank?.state === 'ready';
  const [insertMode, setInsertMode] = useState<'exercise' | 'example'>(defaultAs);
  useEffect(() => {
    setInsertMode(defaultAs);
  }, [defaultAs]);

  const [textbookIndex, setTextbookIndex] = useState<TextbookIndex | null>(null);
  const [activeSectionIds, setActiveSectionIds] = useState<string[]>(project.selectedSectionIds ?? []);
  const [scopeEditorOpen, setScopeEditorOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingOleqs, setLoadingOleqs] = useState(false);
  const [moduleQuestions, setModuleQuestions] = useState<ScopedPickerQuestion[]>([]);
  const [extraBankQuestions, setExtraBankQuestions] = useState<ScopedPickerQuestion[]>([]);
  /** 歷屆段考題庫：該年級可選章節、勾選章節與其題目 */
  const [bankUnits, setBankUnits] = useState<OleqsBankUnitMeta[]>([]);
  const [bankPub, setBankPub] = useState('');
  const [bankSubj, setBankSubj] = useState('');
  const [activeBankIds, setActiveBankIds] = useState<string[]>(project.bankUnitIds ?? []);
  /** 老師手動勾選過段考章節後，不再依課本章節自動對應 */
  const [bankTouched, setBankTouched] = useState((project.bankUnitIds?.length ?? 0) > 0);
  const [practiceFilter, setPracticeFilter] = useState<'all' | 'fresh' | 'seen'>('all');
  const [audienceDraft, setAudienceDraft] = useState(project.audience ?? '');
  useEffect(() => setAudienceDraft(project.audience ?? ''), [project.audience]);
  const [bankQuestions, setBankQuestions] = useState<ScopedPickerQuestion[]>([]);
  const [bankTotal, setBankTotal] = useState(0);
  const [bankError, setBankError] = useState<string | null>(null);
  const [bankPageLoading, setBankPageLoading] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(40);

  const [difficultyFilter, setDifficultyFilter] = useState<'all' | QuestionDifficultyLevel>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [kpMenuOpen, setKpMenuOpen] = useState(true);
  const [uncheckedKps, setUncheckedKps] = useState<Set<string>>(() => new Set());

  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [recentlyInsertedIds, setRecentlyInsertedIds] = useState<Set<string>>(new Set());

  // Sync incoming project.selectedSectionIds if updated externally
  useEffect(() => {
    if (Array.isArray(project.selectedSectionIds) && project.selectedSectionIds.length > 0) {
      setActiveSectionIds(project.selectedSectionIds);
    }
  }, [project.selectedSectionIds]);

  // 1. Load curriculum index once and resolve default fallback sections if project had none
  useEffect(() => {
    let cancelled = false;
    fetchTextbookIndex()
      .then((idx) => {
        if (cancelled) return;
        setTextbookIndex(idx);
        if ((project.selectedSectionIds?.length ?? 0) === 0) {
          const targetGrade = project.grade ?? (project.stage === 'senior_high' ? 10 : 8);
          const preferredGrades = [
            ...idx.grades.filter((g) => g.grade === targetGrade),
            ...idx.grades.filter((g) => g.grade !== targetGrade),
          ];
          const fallbackIds: string[] = [];
          for (const g of preferredGrades) {
            const matchedSub = g.subjects.find((s) => matchesProjectSubject(s.subject, project.subject));
            if (matchedSub && matchedSub.units[0]?.sections.length) {
              for (const sec of matchedSub.units[0].sections.slice(0, 2)) {
                fallbackIds.push(sec.id);
              }
              break;
            }
          }
          if (fallbackIds.length > 0) {
            setActiveSectionIds((prev) => (prev.length > 0 ? prev : fallbackIds));
          }
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [project.grade, project.stage, project.subject, project.selectedSectionIds]);

  const sectionIndexMap = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        code: string;
        title: string;
        unitTitle: string;
        subjectName: string;
        gradeLabel: string;
        modulePath: string;
        semester: string;
      }
    >();
    if (!textbookIndex) return map;
    for (const g of textbookIndex.grades) {
      const gradeLabel =
        g.grade <= 9
          ? `國${g.grade === 7 ? '七' : g.grade === 8 ? '八' : '九'}`
          : `高${g.grade === 10 ? '一' : g.grade === 11 ? '二' : '三'}`;
      for (const sub of g.subjects) {
        for (const unit of sub.units) {
          for (const sec of unit.sections) {
            map.set(sec.id, {
              id: sec.id,
              code: sec.section_code,
              title: sec.section_title,
              unitTitle: unit.unit_title,
              subjectName: sub.subject_name,
              gradeLabel,
              modulePath: sec.module_path,
              semester: unit.semester,
            });
            for (const ext of sec.extensions ?? []) {
              if (map.has(ext.id)) continue;
              map.set(ext.id, {
                id: ext.id,
                code: '補充',
                title: ext.title.replace(/^【課外補充】\s*/, ''),
                unitTitle: unit.unit_title,
                subjectName: sub.subject_name,
                gradeLabel,
                modulePath: ext.module_path,
                semester: unit.semester,
              });
            }
          }
        }
      }
    }
    return map;
  }, [textbookIndex]);

  // 2. Load checked modular sections whenever activeSectionIds changes
  useEffect(() => {
    if (!textbookIndex) return;
    let cancelled = false;
    setLoading(true);
    setUncheckedKps(new Set());
    setCheckedIds(new Set());

    const paths = activeSectionIds
      .map((id) => sectionIndexMap.get(id)?.modulePath)
      .filter((p): p is string => Boolean(p));

    if (paths.length === 0) {
      setModuleQuestions([]);
      setLoading(false);
      return;
    }

    Promise.all([
      Promise.all(paths.map((p) => fetchTextbookModule(p))),
      new Promise<void>((r) => setTimeout(r, 260)),
    ])
      .then(([modules]: [TextbookModule[], void]) => {
        if (cancelled) return;
        setModuleQuestions(extractScopedPickerQuestions(modules));
      })
      .catch(() => {
        if (!cancelled) setModuleQuestions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [textbookIndex, activeSectionIds, sectionIndexMap]);

  // 3. Load matching local QuestionBank items + best-effort matching OLE-QS exam questions
  useEffect(() => {
    let cancelled = false;
    const bankStore = new QuestionBankStore();
    const subjectName = SUBJECT_LABELS[project.subject] ?? '數學';

    async function loadSupplement() {
      const merged: ScopedPickerQuestion[] = [];
      try {
        const localItems = await bankStore.listItems();
        const filteredLocal = localItems.filter(
          (item) => project.subject === 'general' || item.subject === project.subject,
        );
        for (const item of filteredLocal.slice(0, 12)) {
          const exNode = item.nodeJson;
          merged.push({
            id: `local:${item.id}`,
            source: 'local',
            sourceLabel: '個人題庫',
            sectionId: 'local',
            sectionLabel: '個人收藏',
            difficulty: 'intermediate',
            knowledgePoints:
              item.tags.length > 0 ? item.tags : [`${subjectName}收藏題`],
            questionTypeLabel: '個人收藏題',
            stemMarkdown: item.title,
            exerciseNode: {
              ...exNode,
              type: 'exercise',
            },
            exampleNode: {
              type: 'example',
              attrs: { id: `ex-${item.id}`, title: item.title.slice(0, 24) },
              content: Array.isArray(exNode.content)
                ? exNode.content
                : [{ type: 'paragraph', content: [{ type: 'text', text: item.title }] }],
            },
          });
        }
      } catch {
        // ignore IndexedDB error
      }

      if (!cancelled) setExtraBankQuestions(merged);
    }

    loadSupplement();
    return () => {
      cancelled = true;
    };
  }, [project.subject, project.grade]);

  // 4. 歷屆段考題庫章節清單（依專案年級與科目）
  useEffect(() => {
    let cancelled = false;
    const grade = project.grade ?? (project.stage === 'senior_high' ? 10 : 8);
    if (!bank || !bankReady) {
      setBankUnits([]);
      return;
    }
    bank.source
      .index(grade)
      .then((units) => {
        if (!cancelled) setBankUnits(units.filter((u) => matchesProjectSubject(u.subj, project.subject)));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setBankUnits([]);
        setBankError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [bank, bankReady, project.grade, project.stage, project.subject]);

  // 5. 段考題庫：依勾選章節、難度、關鍵字向伺服器分頁取題（每頁 40 題，計入每日用量）
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 400);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const toPickerQuestions = (result: Awaited<ReturnType<NonNullable<BankAccess>['source']['browse']>>) => {
    const out: ScopedPickerQuestion[] = [];
    const order = new Map(result.questions.map((q, idx) => [q.id, idx]));
    for (const mod of oleqsResultToModules(result, () => 0)) {
      const unitId = mod.id.slice('oleqs-'.length);
      const unit = result.units.find((u) => u.id === unitId);
      const label = unit ? `${unit.pub ? `${unit.pub} ` : ''}${unit.code} ${unit.title}` : mod.meta.section_title;
      const sourceById = new Map(mod.exercises.map((ex) => [`${mod.id}:${ex.exercise_id}`, ex.source_label ?? '']));
      for (const q of extractScopedPickerQuestions([mod])) {
        if (q.source !== 'module-exercise') continue;
        out.push({
          ...q,
          source: 'oleqs',
          sourceLabel: sourceById.get(q.id) || '歷屆段考',
          sectionLabel: label,
          knowledgePoints: [label],
          questionTypeLabel: `段考${q.questionTypeLabel}`,
        });
      }
    }
    // 依伺服器順序排列（分頁穩定）
    return out.sort(
      (a, b) => (order.get(a.id.split(':').pop() ?? '') ?? 0) - (order.get(b.id.split(':').pop() ?? '') ?? 0),
    );
  };

  const loadBankPage = async (offset: number) => {
    if (!bank || !bankReady || activeBankIds.length === 0) return;
    setBankPageLoading(true);
    setBankError(null);
    try {
      const result = await bank.source.browse({
        unitIds: activeBankIds,
        level: difficultyFilter === 'all' ? null : difficultyFilter,
        query: debouncedQuery || null,
        offset,
        limit: BANK_PAGE,
      });
      const page = toPickerQuestions(result);
      setBankTotal(result.total);
      setBankQuestions((prev) => (offset === 0 ? page : [...prev, ...page]));
    } catch (err) {
      setBankError(err instanceof Error ? err.message : String(err));
      if (offset === 0) setBankQuestions([]);
    } finally {
      setBankPageLoading(false);
    }
  };

  useEffect(() => {
    setVisibleCount(BANK_PAGE);
    setBankQuestions([]);
    setBankTotal(0);
    if (activeBankIds.length === 0) return;
    setLoadingOleqs(true);
    void loadBankPage(0).finally(() => setLoadingOleqs(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBankIds, difficultyFilter, debouncedQuery, bankReady]);

  /** 社會、自然等合科專案：依分科（歷史／地理／公民…）切換；預設取專案名稱提到的分科 */
  const bankSubjects = useMemo(() => [...new Set(bankUnits.map((u) => u.subj))], [bankUnits]);
  const effectiveBankSubj = bankSubjects.includes(bankSubj)
    ? bankSubj
    : (bankSubjects.find((k) => project.name.includes(BANK_SUBJECT_NAMES[k] ?? '\u0000')) ?? bankSubjects[0] ?? '');
  const bankUnitsForSubj = useMemo(
    () => bankUnits.filter((u) => u.subj === effectiveBankSubj),
    [bankUnits, effectiveBankSubj],
  );

  const bankPubs = useMemo(() => {
    const totals = new Map<string, number>();
    for (const u of bankUnitsForSubj) totals.set(u.pub, (totals.get(u.pub) ?? 0) + u.total);
    return [...totals.entries()].sort((x, y) => y[1] - x[1]).map(([p]) => p);
  }, [bankUnitsForSubj]);
  const rememberedPub = effectiveBankSubj ? readBankPub(effectiveBankSubj) : null;
  const effectiveBankPub = bankPubs.includes(bankPub)
    ? bankPub
    : rememberedPub !== null && bankPubs.includes(rememberedPub)
      ? rememberedPub
      : (bankPubs[0] ?? '');

  // 依目前的課本模組章節自動勾選對應的段考題庫章節（老師未手動調整前）
  useEffect(() => {
    if (bankTouched || !bankReady || bankUnitsForSubj.length === 0 || sectionIndexMap.size === 0) return;
    const candidates = bankUnitsForSubj.filter((u) => u.pub === effectiveBankPub || u.pub === '');
    const sections = activeSectionIds
      .map((id) => sectionIndexMap.get(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .map((x) => ({ title: x.title, semester: x.semester }));
    const next = suggestOleqsUnitsForSections(sections, candidates);
    setActiveBankIds((prev) => (prev.length === next.length && prev.every((id, i) => id === next[i]) ? prev : next));
  }, [bankTouched, bankReady, bankUnitsForSubj, effectiveBankPub, activeSectionIds, sectionIndexMap]);

  const toggleBankUnit = (id: string) => {
    setBankTouched(true);
    const next = activeBankIds.includes(id) ? activeBankIds.filter((x) => x !== id) : [...activeBankIds, id];
    setActiveBankIds(next);
    onUpdateBankUnits?.(next);
  };

  const choosePub = (p: string) => {
    setBankPub(p);
    if (effectiveBankSubj) rememberBankPub(effectiveBankSubj, p);
    // 換版本：清掉舊版本的勾選，重新依課本章節對應
    setBankTouched(false);
    onUpdateBankUnits?.([]);
  };

  const practiceSeenOf = (q: ScopedPickerQuestion) => (q.sourceRef ? practice?.seen.get(q.sourceRef) : undefined);

  const allQuestions = useMemo(
    () => [...moduleQuestions, ...bankQuestions, ...extraBankQuestions],
    [moduleQuestions, bankQuestions, extraBankQuestions],
  );

  // Knowledge point stats across scoped questions
  const knowledgePointStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of allQuestions) {
      for (const kp of q.knowledgePoints) {
        counts.set(kp, (counts.get(kp) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [allQuestions]);

  const difficultyCounts = useMemo(() => {
    const counts = { all: allQuestions.length, basic: 0, intermediate: 0, advanced: 0 };
    for (const q of allQuestions) {
      counts[q.difficulty] += 1;
    }
    return counts;
  }, [allQuestions]);

  const activeKpCount = useMemo(
    () => knowledgePointStats.filter((k) => !uncheckedKps.has(k.name)).length,
    [knowledgePointStats, uncheckedKps],
  );

  const filteredQuestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return allQuestions.filter((q) => {
      if (difficultyFilter !== 'all' && q.difficulty !== difficultyFilter) return false;
      if (practiceFilter !== 'all' && practice) {
        const seen = Boolean(q.sourceRef && practice.seen.has(q.sourceRef));
        if (practiceFilter === 'seen' ? !seen : seen) return false;
      }
      if (knowledgePointStats.length > 0) {
        if (activeKpCount === 0) return false;
        if (!q.knowledgePoints.some((kp) => !uncheckedKps.has(kp))) return false;
      }
      if (query) {
        const hay = `${q.stemMarkdown} ${q.sectionLabel} ${q.knowledgePoints.join(' ')}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [allQuestions, difficultyFilter, uncheckedKps, knowledgePointStats.length, activeKpCount, searchQuery, practiceFilter, practice]);

  const toggleKnowledgePoint = (kp: string) => {
    setUncheckedKps((prev) => {
      const next = new Set(prev);
      if (next.has(kp)) next.delete(kp);
      else next.add(kp);
      return next;
    });
  };

  const selectAllKps = () => {
    setUncheckedKps(new Set());
  };

  const clearAllKps = () => {
    setUncheckedKps(new Set(knowledgePointStats.map((k) => k.name)));
  };

  const handleToggleSectionScope = (sectionId: string) => {
    const next = activeSectionIds.includes(sectionId)
      ? activeSectionIds.filter((id) => id !== sectionId)
      : [...activeSectionIds, sectionId];
    setActiveSectionIds(next);
    onUpdateSelectedSections?.(next);
  };

  const insertSingle = (q: ScopedPickerQuestion, asKind: 'exercise' | 'example') => {
    const rawNode = asKind === 'example' ? q.exampleNode : q.exerciseNode;
    const fresh = cloneNodeWithFreshId(rawNode, asKind === 'example' ? 'ex' : 'q');
    void inlineOleqsFigures([fresh], (key) => (bank ? bank.source.image(key) : Promise.reject(new Error('no bank')))).then(onInsertNodes);
    setRecentlyInsertedIds((prev) => new Set(prev).add(q.id));
  };

  const handleBatchInsert = () => {
    const chosen = filteredQuestions.filter((q) => checkedIds.has(q.id));
    if (chosen.length === 0) return;
    const nodes = chosen.map((q) =>
      cloneNodeWithFreshId(
        insertMode === 'example' ? q.exampleNode : q.exerciseNode,
        insertMode === 'example' ? 'ex' : 'q',
      ),
    );
    void inlineOleqsFigures(nodes, (key) => (bank ? bank.source.image(key) : Promise.reject(new Error('no bank')))).then(onInsertNodes);
    setRecentlyInsertedIds((prev) => {
      const next = new Set(prev);
      chosen.forEach((q) => next.add(q.id));
      return next;
    });
    setCheckedIds(new Set());
  };

  const scopeSubjectsForGrade = useMemo(() => {
    if (!textbookIndex) return [];
    const targetGrade = project.grade ?? (project.stage === 'senior_high' ? 10 : 8);
    const gradeObj =
      textbookIndex.grades.find((g) => g.grade === targetGrade) ?? textbookIndex.grades[0];
    if (!gradeObj) return [];
    const matched = gradeObj.subjects.filter((s) => matchesProjectSubject(s.subject, project.subject));
    return matched.length > 0 ? matched : gradeObj.subjects;
  }, [textbookIndex, project.grade, project.stage, project.subject]);

  return (
    <aside className="flex h-full w-full sm:w-[390px] shrink-0 flex-col border-l-2 border-slate-900 bg-white overflow-hidden lectern-drawer-right print:hidden">
      <div className="h-1 w-full lectern-gradient-bar shrink-0" />

      {/* Header */}
      <div className="shrink-0 border-b border-slate-300 bg-slate-50 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookPlus className="h-4 w-4 text-indigo-700" />
            <h2 className="text-sm font-extrabold text-slate-950">插入自選題／範圍題庫</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-slate-300 bg-white p-1 text-slate-500 hover:border-slate-900 hover:text-slate-950 cursor-pointer"
            title="收合右側題庫工具列"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center border border-slate-300 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setInsertMode('exercise')}
              className={`px-2 py-0.5 font-semibold cursor-pointer ${
                insertMode === 'exercise' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              插入為自選題
            </button>
            <button
              type="button"
              onClick={() => setInsertMode('example')}
              className={`px-2 py-0.5 font-semibold cursor-pointer ${
                insertMode === 'example' ? 'bg-indigo-700 text-white' : 'text-slate-600'
              }`}
            >
              插入為例題
            </button>
          </div>

          <button
            type="button"
            onClick={() => setScopeEditorOpen((v) => !v)}
            className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-slate-900 cursor-pointer"
          >
            <SlidersHorizontal className="h-3 w-3" />
            章節範圍（{activeSectionIds.length + activeBankIds.length} 節）
            {scopeEditorOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>

        {/* Collapsible Scope Adjuster */}
        {scopeEditorOpen && (
          <div className="mt-2 max-h-[45vh] overflow-y-auto border border-slate-300 bg-white p-2 space-y-1.5 text-xs">
            {!bankReady && (
              <div className="space-y-1 border-b border-slate-200 pb-2" data-drawer-bank-login="">
                <div className="font-bold text-slate-700">歷屆段考題庫</div>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span>
                    {bank?.state === 'beta'
                      ? '開發中，暫未開放。'
                      : bank?.state === 'consent'
                        ? '請在雲端面板完成同意條款後使用。'
                        : '登入後可依章節挑選各校段考題。'}
                  </span>
                  {bank && bank.state !== 'loading' && bank.state !== 'beta' && (
                    <button
                      type="button"
                      onClick={bank.onLogin}
                      className="shrink-0 cursor-pointer bg-[#12766e] px-2 py-1 font-bold text-white"
                    >
                      {bank.state === 'consent' ? '開啟雲端面板' : '登入'}
                    </button>
                  )}
                </div>
              </div>
            )}
            {bankUnits.length > 0 && (
              <div className="space-y-1 border-b border-slate-200 pb-2">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="font-bold text-slate-700">歷屆段考題庫</span>
                  {bankSubjects.length > 1 &&
                    bankSubjects.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setBankSubj(k)}
                        className={`border px-1.5 py-0.5 text-[11px] font-bold cursor-pointer ${
                          k === effectiveBankSubj ? 'border-[#12766e] bg-[#12766e] text-white' : 'border-slate-300 text-slate-600'
                        }`}
                      >
                        {BANK_SUBJECT_NAMES[k] ?? k}
                      </button>
                    ))}
                  {bankPubs.length > 1 &&
                    bankPubs.map((p) => (
                      <button
                        key={p || 'std'}
                        type="button"
                        onClick={() => choosePub(p)}
                        className={`border px-1.5 py-0.5 text-[11px] font-bold cursor-pointer ${
                          p === effectiveBankPub ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600'
                        }`}
                      >
                        {p || '通用'}
                      </button>
                    ))}
                </div>
                <div className="grid grid-cols-1 gap-0.5 pl-1">
                  {bankUnitsForSubj
                    .filter((u) => u.pub === effectiveBankPub)
                    .map((u) => (
                      <label key={u.id} className="flex items-center gap-1.5 px-1 py-0.5 hover:bg-slate-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeBankIds.includes(u.id)}
                          onChange={() => toggleBankUnit(u.id)}
                          data-drawer-bank-unit={u.code}
                        />
                        <span className="font-mono text-[11px] text-slate-500">{u.lv === 'J' ? (u.s === 2 ? '下' : '上') : ''}{u.code}</span>
                        <span className="truncate text-slate-800">{u.title}</span>
                        <span className="ml-auto shrink-0 text-[10px] text-slate-400">{u.total}</span>
                      </label>
                    ))}
                </div>
              </div>
            )}
            <div className="font-bold text-slate-700">課本模組章節：</div>
            {scopeSubjectsForGrade.map((sub) =>
              sub.units.map((u) => (
                <div key={u.unit_code} className="space-y-0.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    {sub.subject_name}・{u.unit_title}
                  </div>
                  <div className="grid grid-cols-1 gap-0.5 pl-1">
                    {u.sections.map((sec) => {
                      const checked = activeSectionIds.includes(sec.id);
                      return (
                        <label
                          key={sec.id}
                          className="flex items-center gap-1.5 px-1 py-0.5 hover:bg-slate-100 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleSectionScope(sec.id)}
                          />
                          <span className="font-mono text-[11px] text-slate-500">{sec.section_code}</span>
                          <span className="truncate text-slate-800">{sec.section_title}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )),
            )}
          </div>
        )}
      </div>

      {/* 施測對象與班級練習紀錄 */}
      {onUpdateAudience && (
        <div className="shrink-0 border-b border-slate-300 bg-white px-2.5 py-2 text-xs space-y-1.5" data-practice-panel="">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 font-bold text-slate-700">施測對象</span>
            <input
              type="text"
              list="pageout-audience-options"
              value={audienceDraft}
              maxLength={40}
              placeholder="班級，如 801"
              onChange={(e) => setAudienceDraft(e.target.value)}
              onBlur={() => {
                if (audienceDraft.trim() !== (project.audience ?? '')) onUpdateAudience(audienceDraft.trim());
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className="h-7 min-w-0 flex-1 border border-slate-300 px-2 focus:border-slate-900 focus:outline-none"
              data-audience-input=""
            />
            <datalist id="pageout-audience-options">
              {audienceOptions.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>
          {practice && practice.documentCount > 0 ? (
            <>
              <div className="text-[11px] text-slate-600" data-practice-summary="">
                {practice.audience} 已寫過 {practice.documentCount} 份、{practice.questionCount} 題：
                {Object.entries(practice.typeCounts)
                  .sort((a, b) => b[1] - a[1])
                  .map(([t, n]) => `${PRACTICE_TYPE_LABELS[t] ?? t} ${n}`)
                  .join('、')}
              </div>
              <div className="grid grid-cols-3 border border-slate-300 bg-slate-50">
                {(
                  [
                    ['all', '全部題目'],
                    ['fresh', '未練習過'],
                    ['seen', '重複練習'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPracticeFilter(id)}
                    data-practice-filter={id}
                    className={`border-r last:border-r-0 border-slate-300 py-1 text-center font-semibold cursor-pointer ${
                      practiceFilter === id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="text-[11px] text-slate-500">
              {project.audience ? `${project.audience} 尚無練習紀錄；之後出題會標示寫過的題目。` : '設定班級後，會標示此班寫過的題目與題型。'}
            </div>
          )}
        </div>
      )}

      {/* Filters: Difficulty + Knowledge Points (Default All Selected) + Search */}
      <div className="shrink-0 border-b border-slate-300 bg-white p-2.5 space-y-2">
        {/* Difficulty Filter Options */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-600">
            <span>難度篩選</span>
            {loadingOleqs && <span className="text-indigo-600">同步歷屆段考題中…</span>}
          </div>
          <div className="grid grid-cols-4 border border-slate-300 bg-slate-50">
            {DIFFICULTY_META.map((opt) => {
              const count = difficultyCounts[opt.id];
              const active = difficultyFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDifficultyFilter(opt.id)}
                  className={`border-r last:border-r-0 border-slate-300 py-1 text-center text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  {opt.label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Knowledge Point Menu (Default ALL Selected) */}
        <div className="border border-slate-300 bg-slate-50">
          <div className="flex items-center justify-between px-2.5 py-1 text-xs">
            <button
              type="button"
              onClick={() => setKpMenuOpen((v) => !v)}
              className="flex items-center gap-1 font-bold text-slate-800 cursor-pointer"
            >
              <span>
                知識點選單（已選 {activeKpCount} / {knowledgePointStats.length}）
              </span>
              {kpMenuOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={selectAllKps}
                className="border border-slate-300 bg-white px-1.5 py-0.5 font-medium text-slate-700 hover:border-slate-900 cursor-pointer"
              >
                全選
              </button>
              <button
                type="button"
                onClick={clearAllKps}
                className="border border-slate-300 bg-white px-1.5 py-0.5 font-medium text-slate-600 hover:border-slate-900 cursor-pointer"
              >
                取消全選
              </button>
            </div>
          </div>

          {kpMenuOpen && (
            <div className="max-h-24 overflow-y-auto border-t border-slate-200 bg-white p-1.5 flex flex-wrap gap-1">
              {knowledgePointStats.length === 0 ? (
                <span className="text-xs text-slate-400">尚無知識點標籤</span>
              ) : (
                knowledgePointStats.map((kp) => {
                  const isChecked = !uncheckedKps.has(kp.name);
                  return (
                    <label
                      key={kp.name}
                      className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer ${
                        isChecked
                          ? 'border-indigo-600 bg-indigo-50 font-medium text-indigo-900'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleKnowledgePoint(kp.name)}
                        className="accent-indigo-700"
                      />
                      <span>{kp.name}</span>
                      <span className="text-[10px] text-slate-400">({kp.count})</span>
                    </label>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Keyword search */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜尋題目關鍵字、知識點…"
            className="h-8 w-full border border-slate-300 bg-white pl-8 pr-2.5 text-xs focus:border-slate-900 focus:outline-none"
          />
        </div>
      </div>

      {/* Question List */}
      <div className="flex-1 overflow-y-auto bg-slate-50 p-3 space-y-2.5">
        {bank && !bankReady && bank.state !== 'loading' && (
          <div className="flex items-center gap-2 border border-[#12766e] bg-white p-2 text-xs text-slate-700" data-drawer-bank-hint="">
            <span className="flex-1">
              {bank.state === 'beta'
                ? '歷屆段考題庫：開發中，暫未開放。'
                : bank.state === 'consent'
                  ? '歷屆段考題庫：請先在雲端面板完成同意條款。'
                  : '登入後即可在這裡挑選各校歷屆段考題。'}
            </span>
            {bank.state !== 'beta' && (
              <button type="button" onClick={bank.onLogin} className="shrink-0 cursor-pointer bg-[#12766e] px-2 py-1 font-bold text-white">
                {bank.state === 'consent' ? '開啟雲端面板' : '登入'}
              </button>
            )}
          </div>
        )}
        {bankReady && bankUnits.length > 0 && activeBankIds.length === 0 && (
          <div className="flex items-center gap-2 border border-[#12766e] bg-white p-2 text-xs text-slate-700" data-drawer-bank-hint="">
            <span className="flex-1">目前的課本章節找不到對應的段考題庫章節，請手動選擇。</span>
            <button
              type="button"
              onClick={() => setScopeEditorOpen(true)}
              className="shrink-0 cursor-pointer bg-[#12766e] px-2 py-1 font-bold text-white"
            >
              選擇段考章節
            </button>
          </div>
        )}
        {loading ? (
          <RollingTriangleLoader compact label="載入範圍題庫與知識點…" />
        ) : filteredQuestions.length === 0 ? (
          <div className="border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 space-y-2">
            <div>
              {activeKpCount === 0 && knowledgePointStats.length > 0
                ? '目前未勾選任何知識點。'
                : '此篩選條件下沒有符合的題目。'}
            </div>
            {activeKpCount === 0 && knowledgePointStats.length > 0 && (
              <button
                type="button"
                onClick={selectAllKps}
                className="border border-slate-900 bg-slate-900 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
              >
                重新全選知識點
              </button>
            )}
          </div>
        ) : (
          filteredQuestions.slice(0, visibleCount).map((q) => {
            const isChecked = checkedIds.has(q.id);
            const nodeId = String((q.exerciseNode.attrs as { id?: string } | undefined)?.id ?? '');
            const alreadyInDoc =
              recentlyInsertedIds.has(q.id) || (nodeId !== '' && existingNodeIds.has(nodeId));
            const seenInfo = practiceSeenOf(q);
            const diffBadgeClass =
              q.difficulty === 'basic'
                ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                : q.difficulty === 'intermediate'
                  ? 'border-amber-400 bg-amber-50 text-amber-800'
                  : 'border-rose-400 bg-rose-50 text-rose-800';
            const diffLabel =
              q.difficulty === 'basic' ? '基礎' : q.difficulty === 'intermediate' ? '進階' : '挑戰';

            return (
              <div
                key={q.id}
                className={`border bg-white p-3 transition-colors ${
                  isChecked ? 'border-indigo-700 bg-indigo-50/20' : 'border-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {
                        setCheckedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(q.id)) next.delete(q.id);
                          else next.add(q.id);
                          return next;
                        });
                      }}
                    />
                    <span className={`border px-1.5 py-0.5 text-[10px] font-bold ${diffBadgeClass}`}>
                      {diffLabel}
                    </span>
                    <span className="border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      {q.questionTypeLabel}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">{q.sectionLabel}</span>
                  </label>
                  <div className="flex items-center gap-1">
                    {seenInfo && (
                      <span
                        className="border border-amber-500 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                        title={`最近一次：${seenInfo.lastProjectName}`}
                        data-practice-seen=""
                      >
                        {practice?.audience} 已練習{seenInfo.times > 1 ? ` ${seenInfo.times} 次` : ''}・{formatPracticeDate(seenInfo.lastDate)}
                      </span>
                    )}
                    {alreadyInDoc && (
                      <span className="inline-flex items-center gap-0.5 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        <Check className="h-3 w-3" /> 已在講義
                      </span>
                    )}
                  </div>
                </div>

                <div className="mb-1.5 flex flex-wrap gap-1">
                  {q.knowledgePoints.map((kp) => (
                    <span
                      key={kp}
                      className="bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                    >
                      #{kp}
                    </span>
                  ))}
                  <span className="text-[10px] text-slate-400">· {q.sourceLabel}</span>
                </div>

                <div
                  className="text-xs leading-relaxed text-slate-900 [&_.katex]:text-[1em]"
                  dangerouslySetInnerHTML={{ __html: renderRichStemToHtml(q.stemMarkdown) }}
                />
                {q.figures && q.figures.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {q.figures.map((src) => (
                      <BankFigure key={src} src={src} bank={bank} />
                    ))}
                  </div>
                )}

                {Array.isArray(q.options) && q.options.length > 0 && (
                  <div className="mt-1.5 grid grid-cols-2 gap-1 border-t border-slate-100 pt-1 text-[11px] text-slate-600">
                    {q.options.slice(0, 4).map((opt, idx) => (
                      <div
                        key={idx}
                        className="truncate"
                        dangerouslySetInnerHTML={{ __html: renderRichStemToHtml(opt) }}
                      />
                    ))}
                  </div>
                )}

                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
                  <span className="truncate text-[11px] font-medium text-slate-500">
                    {q.answerLabel ? `參考答案：${q.answerLabel}` : '附教師詳解'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => insertSingle(q, 'example')}
                      className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-slate-900 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> 設為例題
                    </button>
                    <button
                      type="button"
                      onClick={() => insertSingle(q, 'exercise')}
                      className="inline-flex items-center gap-1 border border-indigo-700 bg-indigo-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-800 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> 插入自選題
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
        {filteredQuestions.length > visibleCount ? (
          <button
            type="button"
            onClick={() => setVisibleCount((n) => n + BANK_PAGE)}
            className="w-full border border-slate-300 bg-white py-2 text-xs font-bold text-slate-700 hover:border-slate-900 cursor-pointer"
          >
            顯示更多（尚有 {filteredQuestions.length - visibleCount} 題）
          </button>
        ) : (
          bankQuestions.length < bankTotal && (
            <button
              type="button"
              disabled={bankPageLoading}
              onClick={() => {
                setVisibleCount((n) => n + BANK_PAGE);
                void loadBankPage(bankQuestions.length);
              }}
              data-bank-more=""
              className="w-full border border-slate-300 bg-white py-2 text-xs font-bold text-slate-700 hover:border-slate-900 cursor-pointer disabled:opacity-50"
            >
              {bankPageLoading ? '載入中…' : `載入更多段考題（尚有 ${bankTotal - bankQuestions.length} 題）`}
            </button>
          )
        )}
        {bankError && <div className="border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-800">{bankError}</div>}
      </div>

      {/* Batch Insert Sticky Bar */}
      {checkedIds.size > 0 && (
        <div className="shrink-0 border-t-2 border-slate-900 bg-white px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            已勾選 {checkedIds.size} 題（{insertMode === 'example' ? '以例題格式' : '以自選題格式'}）
          </span>
          <Button size="sm" onClick={handleBatchInsert}>
            <Plus className="h-3.5 w-3.5" /> 批次插入
          </Button>
        </div>
      )}
    </aside>
  );
}
