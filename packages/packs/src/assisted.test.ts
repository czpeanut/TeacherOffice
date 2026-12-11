import { describe, expect, it } from 'vitest';
import {
  buildAssistedExamContent,
  buildAssistedHandoutContent,
  chooseOptionColumns,
  filterModuleForHandout,
  type TextbookModule,
} from './modularTextbook.js';

const mod: TextbookModule = {
  id: 'm1',
  version: '1',
  meta: {
    stage: 'junior_high',
    grade: 8,
    semester: '上',
    subject: 'math',
    unit_title: '乘法公式',
    section_code: '1-1',
    section_title: '乘法公式',
    module_type: 'core',
  },
  concepts: [
    {
      concept_id: 'c1',
      title: '觀念一',
      markdown_content: '甲',
      worked_examples: [{ example_id: 'e1', title: '例1', problem_md: 'p', solution_md: 's' }],
    },
    { concept_id: 'c2', title: '觀念二', markdown_content: '乙' },
  ],
  exercises: [
    { exercise_id: 'x1', type: 'single_choice', level: 'basic', question_md: 'q1', options: ['a', 'b'], answer: 'A', explanation_md: '' },
    { exercise_id: 'x2', type: 'calculation', level: 'intermediate', question_md: 'q2', answer: '1', explanation_md: '' },
    { exercise_id: 'x3', type: 'fill_in', level: 'basic', question_md: 'q3', answer: '2', explanation_md: '' },
  ],
};

const types = (content: unknown) => (content as Array<{ type: string }>).map((b) => b.type);

describe('assisted builders', () => {
  it('filters concepts, examples and exercises', () => {
    const f = filterModuleForHandout(mod, {
      conceptIdsByModule: { m1: ['c1'] },
      includeExamples: false,
      includeBasicExercises: false,
    });
    expect(f.concepts.map((c) => c.concept_id)).toEqual(['c1']);
    expect(f.concepts[0].worked_examples).toEqual([]);
    expect(f.exercises).toEqual([]);
    expect(mod.concepts[0].worked_examples).toHaveLength(1);
  });

  it('handout without exercises has no exercise nodes', () => {
    const c = buildAssistedHandoutContent([mod], { includeExamples: true, includeBasicExercises: false });
    expect(types(c)).not.toContain('exercise');
    expect(types(c)).toContain('example');
  });

  it('exam honours type counts, per-section exclusions and short-answer default', () => {
    const c = buildAssistedExamContent([mod], 'T', {
      levels: ['basic', 'intermediate'],
      typeCounts: { single_choice: 1, calculation: 0 },
    }) as unknown as Array<{ type: string; attrs?: Record<string, unknown>; content?: Array<{ type: string; attrs?: Record<string, unknown> }> }>;
    expect(c.filter((b) => b.type === 'exercise')).toHaveLength(2);
    const sol = c.find((b) => b.type === 'exercise')!.content!.find((x) => x.type === 'solution')!;
    expect(sol.attrs!.showDetail).toBe(false);
    const bars = c.filter((b) => b.type === 'subtitleBar').map((b) => b.attrs!.title);
    expect(bars).toEqual(['單一選擇題', '填充題']);
    const ex = buildAssistedExamContent([mod], 'T', {
      levels: ['basic'],
      excludedTypesByModule: { m1: ['fill_in'] },
      includeDetail: true,
    }) as unknown as Array<{ type: string; content?: Array<{ type: string; attrs?: Record<string, unknown> }> }>;
    const ex1 = ex.filter((b) => b.type === 'exercise');
    expect(ex1).toHaveLength(1);
    expect(ex1[0].content!.find((x) => x.type === 'solution')!.attrs!.showDetail).toBe(true);
  });

  it('chooses two options per row only when they are short', () => {
    expect(chooseOptionColumns(['$1$', '$2$', '$3$', '$4$'])).toBe(2);
    expect(chooseOptionColumns(['這是一個很長很長很長的選項敘述', '短'])).toBe(1);
    expect(chooseOptionColumns(['這是一個稍長的選項敘述', '短'], false)).toBe(2);
  });

  it('exam groups by type in fixed order and filters level', () => {
    const c = buildAssistedExamContent([mod], 'T', { levels: ['basic'] });
    const t = types(c);
    expect(t[0]).toBe('examHeader');
    expect(t.filter((x) => x === 'subtitleBar')).toHaveLength(2);
    expect(t.filter((x) => x === 'exercise')).toHaveLength(2);
    const all = buildAssistedExamContent([mod], 'T', { levels: ['basic', 'intermediate'] });
    expect(types(all).filter((x) => x === 'subtitleBar')).toHaveLength(3);
  });
});
