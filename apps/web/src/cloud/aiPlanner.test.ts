import { describe, expect, it } from 'vitest';
import {
  detectHintsFromPrompt,
  extractPromptKeywords,
  filterModulesForPrompt,
  type CandidateModuleInfo,
} from './aiPlanner.js';

describe('aiPlanner prompt hints & candidate ranking', () => {
  it('detects math subject from vector/dot-product keywords even without the word 數學', () => {
    const hints = detectHintsFromPrompt('幫我出一份高一平面向量內積應用隨堂測驗');
    expect(hints.subject).toBe('math');
    expect(hints.grade).toBe(10);
    expect(hints.docMode).toBe('exam');
  });

  it('extracts CJK n-gram keywords and ranks cross-grade vector module first without mixing science', () => {
    const prompt = '幫我出一份高一平面向量內積應用隨堂測驗';
    const hints = detectHintsFromPrompt(prompt);
    const kws = extractPromptKeywords(prompt);
    expect(kws).toContain('平面');
    expect(kws).toContain('向量');
    expect(kws).toContain('內積');

    const modules: CandidateModuleInfo[] = [
      {
        id: 'sh-10-phy-01-01',
        path: 'modules/senior_high/grade_10/physics/sh-10-phy-01-01.json',
        grade: 10,
        stage: 'senior_high',
        subject: 'science',
        title: '1-1 科學態度、物理量與四大基本交互作用力',
      },
      {
        id: 'sh-10-math-04-03',
        path: 'modules/senior_high/grade_10/math/sh-10-math-04-03.json',
        grade: 10,
        stage: 'senior_high',
        subject: 'math',
        title: '4-3 正弦定理與餘弦定理',
      },
      {
        id: 'sh-11-math-01-03',
        path: 'modules/senior_high/grade_11/math/sh-11-math-01-03.json',
        grade: 11,
        stage: 'senior_high',
        subject: 'math',
        title: '1-3 平面向量（線性組合、內積與正射影）',
      },
    ];

    const ranked = filterModulesForPrompt(modules, hints.grade, hints.subject, prompt, hints.sectionCodes);
    expect(ranked[0]?.id).toBe('sh-11-math-01-03');
    expect(ranked.some((m) => m.subject === 'science')).toBe(false);
  });
});
