/**
 * 班級練習紀錄：從同一施測對象（班級）過去的考卷／講義內容，
 * 彙整寫過的題目（依 sourceRef）與題型題數，作為下次出題的重複練習提示。
 * 只記班級層級，不含任何學生資料。
 */

export interface PracticeRef {
  sourceRef: string;
  qtype: string;
}

export interface PracticeDocument {
  projectId: string;
  projectName: string;
  /** ISO 時間（取專案建立時間） */
  date: string;
  refs: PracticeRef[];
}

export interface PracticeSeen {
  /** 最近一次寫到的日期（ISO） */
  lastDate: string;
  lastProjectName: string;
  /** 寫過幾次 */
  times: number;
}

export interface PracticeSummary {
  audience: string;
  documentCount: number;
  questionCount: number;
  /** 題型 → 題數（含重複） */
  typeCounts: Record<string, number>;
  seen: Map<string, PracticeSeen>;
  documents: Array<{ projectId: string; projectName: string; date: string; count: number }>;
}

/** 走訪 TipTap JSON，取出例題／練習題上的 sourceRef 與題型 */
export function collectPracticeRefs(content: unknown): PracticeRef[] {
  const out: PracticeRef[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const n = node as { type?: unknown; attrs?: Record<string, unknown>; content?: unknown };
    if ((n.type === 'exercise' || n.type === 'example') && typeof n.attrs?.sourceRef === 'string' && n.attrs.sourceRef) {
      out.push({ sourceRef: n.attrs.sourceRef, qtype: typeof n.attrs.qtype === 'string' ? n.attrs.qtype : 'other' });
    }
    if (n.content) walk(n.content);
  };
  walk(content);
  return out;
}

export function summarizePractice(audience: string, docs: PracticeDocument[]): PracticeSummary {
  const sorted = [...docs].sort((a, b) => a.date.localeCompare(b.date));
  const seen = new Map<string, PracticeSeen>();
  const typeCounts: Record<string, number> = {};
  let questionCount = 0;
  for (const doc of sorted) {
    const unique = new Map(doc.refs.map((r) => [r.sourceRef, r.qtype]));
    for (const [ref, qtype] of unique) {
      questionCount++;
      typeCounts[qtype] = (typeCounts[qtype] ?? 0) + 1;
      const prev = seen.get(ref);
      seen.set(ref, { lastDate: doc.date, lastProjectName: doc.projectName, times: (prev?.times ?? 0) + 1 });
    }
  }
  return {
    audience,
    documentCount: sorted.filter((d) => d.refs.length > 0).length,
    questionCount,
    typeCounts,
    seen,
    documents: sorted
      .filter((d) => d.refs.length > 0)
      .reverse()
      .map((d) => ({ projectId: d.projectId, projectName: d.projectName, date: d.date, count: new Set(d.refs.map((r) => r.sourceRef)).size })),
  };
}
