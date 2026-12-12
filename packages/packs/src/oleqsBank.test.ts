import { describe, expect, it } from 'vitest';
import { buildAssistedExamContent } from './modularTextbook.js';
import {
  countOleqsUnitByType,
  inlineOleqsFigures,
  oleqsResultToModules,
  oleqsUnitToModule,
  suggestOleqsUnitsForSections,
  type OleqsBankQuestion,
  type OleqsBankUnitMeta,
} from './oleqsBank.js';

const unit: OleqsBankUnitMeta = {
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
  n: { single_choice: [1, 1, 0], fill_in: [1, 0, 0] },
  total: 3,
};

const questions: OleqsBankQuestion[] = [
  {
    id: 'doc_111_台中_五權_數學_g8s1e1_s1_1',
    u: 'J8-test',
    t: 'single_choice',
    l: 'basic',
    src: '111 台中五權 八上第1次段考',
    q: '下列何者<u>錯誤</u>？',
    o: ['(A) $1$', '(B) $2$', '(C) $3$', '(D) $4$'],
    a: '(C)',
  },
  {
    id: 'doc_112_台北_新興_數學_g8s1e1_s1_2',
    u: 'J8-test',
    t: 'single_choice',
    l: 'intermediate',
    src: '112 台北新興 八上第1次段考',
    q: '比較如下：\n| 甲 | 乙 |\n| :--- | :--- |\n| $1$ | 2 |',
    o: ['(A) 甲', '(B) 乙'],
    a: '(B)',
  },
  {
    id: 'doc_112_台北_新興_數學_g8s1e1_s2_1',
    u: 'J8-test',
    t: 'fill_in',
    l: 'basic',
    src: '112 台北新興 八上第1次段考',
    q: '$204^2-196^2=$＿＿＿',
    a: '3200',
    im: [['abc123', 234, 210]],
  },
];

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
  it('converts server questions into an exam-ready module with source tags', () => {
    const mod = oleqsUnitToModule(unit, questions, () => 0);
    expect(mod.id).toBe('oleqs-J8-test');
    expect(mod.meta.section_title).toBe('乘法公式');
    expect(mod.exercises.map((e) => e.level)).toEqual(['basic', 'basic', 'intermediate']);
    const first = mod.exercises.find((e) => e.exercise_id.endsWith('s1_1'))!;
    expect(first.explanation_md).toBe('參考答案：(C)（111 台中五權 八上第1次段考）');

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

  it('turns stem images into sized figures and inlines them as data URLs', async () => {
    const mods = oleqsResultToModules({ units: [unit, { ...unit, id: 'J8-empty' }], questions }, () => 0);
    expect(mods).toHaveLength(1);
    expect(mods[0].exercises.find((e) => e.exercise_id.endsWith('s2_1'))!.figures).toEqual([
      { src: 'oleqs-img:abc123', width: 23 },
    ]);
    const content = buildAssistedExamContent(mods, '測驗', {
      levels: ['basic'],
      typeCounts: { fill_in: 1 },
    }) as unknown as Node[];
    const fig = find(content, (n) => n.type === 'figure');
    expect(fig?.attrs).toMatchObject({ kind: 'image', imageDataUrl: 'oleqs-img:abc123', imageWidth: 23 });

    const keys: string[] = [];
    await inlineOleqsFigures(content, async (key) => {
      keys.push(key);
      return new Blob(['x'], { type: 'image/webp' });
    });
    expect(keys).toEqual(['abc123']);
    expect(String(fig?.attrs?.imageDataUrl)).toMatch(/^data:image\/webp;base64,/);
  });

  it('counts questions per type for the chosen levels', () => {
    const meta: OleqsBankUnitMeta = { ...unit, n: { single_choice: [3, 2, 1], fill_in: [0, 4, 0] }, total: 10 };
    expect(countOleqsUnitByType(meta, ['basic'])).toMatchObject({ single_choice: 3, fill_in: 0 });
    expect(countOleqsUnitByType(meta, ['basic', 'intermediate', 'advanced'])).toMatchObject({ single_choice: 6, fill_in: 4 });
  });

  it('suggests bank units for textbook sections by title within the same semester', () => {
    const units: OleqsBankUnitMeta[] = [
      { ...unit, id: 'a', s: 1, code: '3-2', title: '利用十字交乘法因式分解' },
      { ...unit, id: 'b', s: 2, code: '3-4', title: '中垂線與角平分線性質' },
      { ...unit, id: 'c', s: 1, code: '3-4', title: '角平分線的作圖' },
      { ...unit, id: 'd', s: 2, code: '2-1', title: '線型函數與其圖形' },
    ];
    expect(
      suggestOleqsUnitsForSections(
        [
          { title: '十字交乘法因式分解', semester: '上' },
          { title: '角平分線與中垂線性質', semester: '下' },
        ],
        units,
      ).sort(),
    ).toEqual(['a', 'b']);
    expect(suggestOleqsUnitsForSections([{ title: '機率', semester: '下' }], units)).toEqual([]);
  });
});
