import { describe, expect, it } from 'vitest';
import {
  buildAssistedExamContent,
  buildAssistedHandoutContent,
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
