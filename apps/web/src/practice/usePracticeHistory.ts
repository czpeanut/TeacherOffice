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

const SAVED_AUDIENCES_KEY = 'pageout:audiences';

export function readSavedAudiences(): string[] {
  try {
    const raw = localStorage.getItem(SAVED_AUDIENCES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map((x) => (typeof x === 'string' ? x.trim().slice(0, 40) : '')).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b, 'zh-Hant'),
    );
  } catch {
    return [];
  }
}

export function writeSavedAudiences(list: string[]): string[] {
  const cleaned = [...new Set(list.map((x) => x.trim().slice(0, 40)).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'zh-Hant'),
  );
  try {
    localStorage.setItem(SAVED_AUDIENCES_KEY, JSON.stringify(cleaned));
  } catch {
    // ignore storage quota errors
  }
  return cleaned;
}

export function addSavedAudience(name: string): string[] {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return readSavedAudiences();
  return writeSavedAudiences([...readSavedAudiences(), trimmed]);
}

/** 本機所有已儲存與專案使用過的施測對象（班級）名稱 */
export async function listAudiences(storage: StorageAdapter): Promise<string[]> {
  const projects = await storage.listProjects();
  const fromProjects = projects.map((p) => p.audience?.trim()).filter((a): a is string => Boolean(a));
  const fromSaved = readSavedAudiences();
  return [...new Set([...fromSaved, ...fromProjects])].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
}

export interface AudienceStat {
  name: string;
  projectCount: number;
  lastUpdatedAt: string | null;
}

export async function loadAllAudienceStats(storage: StorageAdapter): Promise<AudienceStat[]> {
  const projects = await storage.listProjects();
  const names = await listAudiences(storage);
  return names.map((name) => {
    const matched = projects.filter((p) => p.audience?.trim() === name);
    const latest = matched.reduce<string | null>(
      (acc, p) => (!acc || p.updatedAt > acc ? p.updatedAt : acc),
      null,
    );
    return {
      name,
      projectCount: matched.length,
      lastUpdatedAt: latest,
    };
  });
}

export async function renameAudienceEverywhere(
  storage: StorageAdapter,
  oldName: string,
  newName: string,
): Promise<void> {
  const from = oldName.trim();
  const to = newName.trim().slice(0, 40);
  if (!from || !to || from === to) return;

  const saved = readSavedAudiences().filter((a) => a !== from);
  writeSavedAudiences([...saved, to]);

  const projects = await storage.listProjects();
  for (const p of projects) {
    if (p.audience?.trim() === from) {
      await storage.saveProjectMeta({ ...p, audience: to });
    }
  }
}

export async function deleteAudienceEverywhere(storage: StorageAdapter, name: string): Promise<void> {
  const target = name.trim();
  if (!target) return;

  const saved = readSavedAudiences().filter((a) => a !== target);
  writeSavedAudiences(saved);

  const projects = await storage.listProjects();
  for (const p of projects) {
    if (p.audience?.trim() === target) {
      const { audience: _removed, ...rest } = p;
      void _removed;
      await storage.saveProjectMeta(rest);
    }
  }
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
