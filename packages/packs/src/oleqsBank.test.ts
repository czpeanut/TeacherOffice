import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildAssistedExamContent } from './modularTextbook.js';
import { countOleqsUnitByType, oleqsUnitToModule, type OleqsBankUnit, type OleqsBankUnitMeta } from './oleqsBank.js';

const unit: OleqsBankUnit = {
  id: 'J8-test',
  lv: 'J',
  g: 8,
  s: 1,
  subj: 'math',
  pub: '翰林',
  book: '',
  ch: '第1章 乘法公式與多項式',
  code: '1-1',
  title: '乘法公式',
  papers: [
    ['doc_111_台中_五權_數學_g8s1e1', '111 台中五權 八上第1次段考'],
    ['doc_112_台北_新興_數學_g8s1e1', '112 台北新興 八上第1次段考'],
  ],
  questions: [
    { k: 's1_1', p: 0, t: 'single_choice', l: 'basic', q: '下列何者<u>錯誤</u>？', o: ['(A) $1$', '(B) $2$', '(C) $3$', '(D) $4$'], a: '(C)' },
    { k: 's1_2', p: 1, t: 'single_choice', l: 'intermediate', q: '比較如下：\n| 甲 | 乙 |\n| :--- | :--- |\n| $1$ | 2 |', o: ['(A) 甲', '(B) 乙'], a: '(B)', v: 1 },
    { k: 's2_1', p: 1, t: 'fill_in', l: 'basic', q: '$204^2-196^2=$＿＿＿', a: '3200', v: 1, im: [['abc123', 234, 210]] },
  ],
};

type Node = { type: string; text?: string; marks?: Array<{ type: string }>; attrs?: Record<string, unknown>; content?: Node[] };

function find(nodes: Node[], pred: (n: Node) => boolean): Node | undefined {
  for (const n of nodes) {
    if (pred(n)) return n;
    const hit = find(n.content ?? [], pred);
    if (hit) return hit;
  }
  return undefined;
}

describe('OLE-QS 段考題庫', () => {
  it('turns stem images into sized figure nodes', () => {
    const mod = oleqsUnitToModule(unit, () => 0, 'https://x/img');
    const ex = mod.exercises.find((e) => e.exercise_id.endsWith('s2_1'))!;
    expect(ex.figures).toEqual([{ src: 'https://x/img/abc123.webp', width: 23 }]);
    const content = buildAssistedExamContent([mod], '測驗', {
      levels: ['basic'],
      typeCounts: { fill_in: 1 },
    }) as unknown as Node[];
    const fig = find(content, (n) => n.type === 'figure');
    expect(fig?.attrs).toMatchObject({ kind: 'image', imageDataUrl: 'https://x/img/abc123.webp', imageWidth: 23 });
  });

  it('converts a unit into an exam-ready module with source tags', () => {
    const mod = oleqsUnitToModule(unit, () => 0);
    expect(mod.id).toBe('oleqs-J8-test');
    expect(mod.meta.section_title).toBe('乘法公式');
    expect(mod.exercises.map((e) => e.level)).toEqual(['basic', 'basic', 'intermediate']);
    const first = mod.exercises.find((e) => e.exercise_id.endsWith('s1_1'))!;
    expect(first.exercise_id).toBe('doc_111_台中_五權_數學_g8s1e1_s1_1');
    expect(first.explanation_md).not.toMatch(/AI|原卷/);

    const content = buildAssistedExamContent([mod], '測驗', {
      levels: ['basic', 'intermediate'],
      typeCounts: { single_choice: 2, fill_in: 1 },
    }) as unknown as Node[];
    const exercises = content.filter((b) => b.type === 'exercise');
    expect(exercises).toHaveLength(3);
    const tags = exercises.map((e) => e.attrs!.tags as string[]);
    expect(tags.every((t) => t.includes('歷屆段考'))).toBe(true);
    expect(tags.flat().some((t) => /AI|原卷答案/.test(t))).toBe(false);

    const underlined = find(content, (n) => n.type === 'text' && n.text === '錯誤');
    expect(underlined?.marks).toEqual([{ type: 'underline' }]);
    expect(find(content, (n) => n.text?.includes('<u>') ?? false)).toBeUndefined();
    const table = find(content, (n) => n.type === 'table');
    expect(table?.content).toHaveLength(2);
    const choices = find(content, (n) => n.type === 'choices' && JSON.stringify(n.attrs).includes('甲'));
    expect((choices!.attrs!.items as Array<{ isCorrect: boolean }>).map((i) => i.isCorrect)).toEqual([false, true]);
  });

  it('counts questions per type for the chosen levels', () => {
    const meta: OleqsBankUnitMeta = { ...unit, n: { single_choice: [3, 2, 1], fill_in: [0, 4, 0] }, total: 10 };
    expect(countOleqsUnitByType(meta, ['basic'])).toMatchObject({ single_choice: 3, fill_in: 0 });
    expect(countOleqsUnitByType(meta, ['basic', 'intermediate', 'advanced'])).toMatchObject({ single_choice: 6, fill_in: 4 });
  });

  it('published bank snapshot is consistent with its index', () => {
    const base = fileURLToPath(new URL('../../../apps/web/public/oleqs', import.meta.url));
    const manifest = JSON.parse(readFileSync(`${base}/manifest.json`, 'utf8')) as { units: number; questions: number };
    let units = 0;
    let questions = 0;
    for (const f of readdirSync(`${base}/index`)) {
      const idx = JSON.parse(readFileSync(`${base}/index/${f}`, 'utf8')) as { units: OleqsBankUnitMeta[] };
      for (const u of idx.units) {
        units++;
        questions += u.total;
      }
    }
    expect(units).toBe(manifest.units);
    expect(questions).toBe(manifest.questions);
    expect(readdirSync(`${base}/units`)).toHaveLength(manifest.units);
    // 抽一個章節檢查欄位與答案格式
    const sampleMeta = (JSON.parse(readFileSync(`${base}/index/J8.json`, 'utf8')) as { units: OleqsBankUnitMeta[] }).units[0];
    const sample = JSON.parse(readFileSync(`${base}/units/${sampleMeta.id}.json`, 'utf8')) as OleqsBankUnit;
    expect(sample.questions).toHaveLength(sampleMeta.total);
    for (const q of sample.questions) {
      expect(q.a.length).toBeGreaterThan(0);
      if (q.t === 'single_choice') expect(q.a).toMatch(/^\([A-Z]\)$/);
    }
  });
});
