import { describe, expect, it } from 'vitest';
import { buildAssistedExamContent } from './modularTextbook.js';
import { oleqsResultToModules } from './oleqsBank.js';
import { collectPracticeRefs, summarizePractice } from './practiceHistory.js';

describe('班級練習紀錄', () => {
  it('collects sourceRef and type from generated exam content', () => {
    const modules = oleqsResultToModules({
      units: [
        { id: 'U1', lv: 'J', g: 8, s: 1, subj: 'math', pub: '翰林', book: '', ch: '', code: '1-1', title: '乘法公式', n: {}, total: 2 },
      ],
      questions: [
        { id: 'q1', u: 'U1', t: 'single_choice', l: 'basic', src: '甲校', q: '1+1=?', o: ['1', '2', '3', '4'], a: 'B' },
        { id: 'q2', u: 'U1', t: 'fill_in', l: 'basic', src: '乙校', q: '2+2=＿', a: '4' },
      ],
    });
    const content = buildAssistedExamContent(modules, '小考', {
      levels: ['basic'],
      typeCounts: { single_choice: 1, fill_in: 1 },
    });
    const refs = collectPracticeRefs(content);
    expect(refs.map((r) => r.sourceRef).sort()).toEqual(['oleqs:q1', 'oleqs:q2']);
    expect(refs.find((r) => r.sourceRef === 'oleqs:q2')?.qtype).toBe('fill_in');
  });

  it('summarizes repeated questions and type counts per class', () => {
    const s = summarizePractice('801', [
      { projectId: 'a', projectName: '第一次小考', date: '2026-10-01T00:00:00Z', refs: [{ sourceRef: 'x', qtype: 'single_choice' }] },
      {
        projectId: 'b',
        projectName: '第二次小考',
        date: '2026-11-01T00:00:00Z',
        refs: [
          { sourceRef: 'x', qtype: 'single_choice' },
          { sourceRef: 'y', qtype: 'fill_in' },
        ],
      },
      { projectId: 'c', projectName: '講義', date: '2026-11-02T00:00:00Z', refs: [] },
    ]);
    expect(s.documentCount).toBe(2);
    expect(s.questionCount).toBe(3);
    expect(s.typeCounts).toEqual({ single_choice: 2, fill_in: 1 });
    expect(s.seen.get('x')).toEqual({ lastDate: '2026-11-01T00:00:00Z', lastProjectName: '第二次小考', times: 2 });
    expect(s.documents[0].projectName).toBe('第二次小考');
  });
});
