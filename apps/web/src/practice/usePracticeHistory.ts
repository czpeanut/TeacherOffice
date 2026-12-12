import { useEffect, useState } from 'react';
import type { StorageAdapter } from '@lectern/model';
import { collectPracticeRefs, summarizePractice, type PracticeDocument, type PracticeSummary } from '@lectern/packs';

export const PRACTICE_TYPE_LABELS: Record<string, string> = {
  single_choice: '單選',
  multi_choice: '多選',
  fill_in: '填充',
  true_false: '是非',
  short_answer: '簡答',
  calculation: '計算',
  proof: '證明',
  worked_example: '例題',
  other: '其他',
};

export function formatPracticeDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 本機所有專案用過的施測對象（班級）名稱 */
export async function listAudiences(storage: StorageAdapter): Promise<string[]> {
  const projects = await storage.listProjects();
  return [...new Set(projects.map((p) => p.audience?.trim()).filter((a): a is string => Boolean(a)))].sort((a, b) =>
    a.localeCompare(b, 'zh-Hant'),
  );
}

/** 彙整同一施測對象過去專案（排除目前專案）寫過的題目 */
export async function loadPracticeSummary(
  storage: StorageAdapter,
  audience: string,
  excludeProjectId?: string,
): Promise<PracticeSummary> {
  const projects = (await storage.listProjects()).filter(
    (p) => p.audience?.trim() === audience && p.id !== excludeProjectId,
  );
  const docs: PracticeDocument[] = [];
  for (const p of projects) {
    const refs = [];
    for (const ch of p.chapters) {
      const doc = await storage.loadChapter(p.id, ch.id).catch(() => null);
      if (doc) refs.push(...collectPracticeRefs(doc.content));
    }
    docs.push({ projectId: p.id, projectName: p.name, date: p.createdAt, refs });
  }
  return summarizePractice(audience, docs);
}

export function usePracticeHistory(
  storage: StorageAdapter,
  audience: string | undefined,
  excludeProjectId?: string,
): { summary: PracticeSummary | null; audiences: string[] } {
  const [summary, setSummary] = useState<PracticeSummary | null>(null);
  const [audiences, setAudiences] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    void listAudiences(storage)
      .then((list) => {
        if (!cancelled) setAudiences(list);
      })
      .catch(() => undefined);
    const name = audience?.trim();
    if (!name) {
      setSummary(null);
      return;
    }
    void loadPracticeSummary(storage, name, excludeProjectId)
      .then((s) => {
        if (!cancelled) setSummary(s);
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [storage, audience, excludeProjectId]);
  return { summary, audiences };
}
