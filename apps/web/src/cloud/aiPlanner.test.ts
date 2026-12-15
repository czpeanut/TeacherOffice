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

  it('runs 2-step classify then select via Edge Function without pre-filtering catalog', async () => {
    const calls: Array<{ fn: string; body: Record<string, unknown> }> = [];
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          grades: [
            {
              grade: 11,
              stage: 'senior_high',
              subjects: [
                {
                  subject: 'math',
                  units: [
                    {
                      semester: '上',
                      unit_title: '第三冊',
                      sections: [
                        {
                          id: 'sh-11-math-01-03',
                          section_code: '1-3',
                          section_title: '平面向量（線性組合、內積與正射影）',
                          module_path: 'modules/senior_high/grade_11/math/sh-11-math-01-03.json',
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const origFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as typeof fetch;
    try {
      const { generateAiPlan } = await import('./aiPlanner.js');
      const spec = await generateAiPlan({
        prompt: '幫我出一份高一平面向量內積隨堂測驗',
        selectedAudience: '高一忠',
        bank: {
          state: 'ready',
          onLogin: () => {},
          source: {
            index: async (g) =>
              g === 11
                ? [
                    {
                      id: 'MA-11-VEC',
                      lv: 'S',
                      g: 11,
                      s: 0,
                      subj: 'math',
                      pub: '',
                      book: '數學3A',
                      ch: '平面向量',
                      code: '1-3',
                      title: '平面向量與內積',
                      n: { single_choice: [10, 5, 2] },
                      total: 17,
                    },
                  ]
                : [],
            pick: async () => ({ units: [], questions: [] }),
            browse: async () => ({ units: [], questions: [], total: 0 }),
            image: async () => new Blob(),
          },
        },
        getBackend: async () =>
          ({
            client: {
              functions: {
                invoke: async (fn: string, opts: { body: Record<string, unknown> }) => {
                  calls.push({ fn, body: opts.body });
                  if (opts.body.mode === 'classify') {
                    return {
                      data: {
                        model: 'gemini-3.5-flash-lite',
                        usage: { promptTokens: 200, candidatesTokens: 60 },
                        plan: {
                          docMode: 'exam',
                          subject: 'math',
                          stage: 'senior_high',
                          grade: 11,
                          publisher: '',
                          title: '平面向量內積隨堂測驗',
                          layout: 'exam-single',
                          styleTheme: 'buxiban',
                          audience: '高一忠',
                          examLevels: ['basic', 'intermediate'],
                          singleChoice: 8,
                          fillIn: 4,
                          calculation: 2,
                          includeExamples: false,
                          includeBasicExercises: false,
                          includeDetail: false,
                          avoidPracticed: true,
                          reasoning: '已辨識為高中數學平面向量',
                          warnings: [],
                        },
                      },
                      error: null,
                    };
                  }
                  return {
                    data: {
                      model: 'gemini-3.5-flash-lite',
                      usage: { promptTokens: 500, candidatesTokens: 80 },
                      plan: {
                        selectedModulePaths: ['modules/senior_high/grade_11/math/sh-11-math-01-03.json'],
                        bankUnitIds: ['MA-11-VEC'],
                        title: '平面向量內積隨堂測驗',
                        reasoning: '已選取 1-3 平面向量與對應段考題庫',
                        warnings: [],
                      },
                    },
                    error: null,
                  };
                },
              },
            },
          }) as never,
      });

      expect(calls).toHaveLength(2);
      expect(calls[0]?.body.mode).toBe('classify');
      expect(calls[0]?.body.textbookModules).toBeUndefined();
      expect(calls[1]?.body.mode).toBe('select');
      expect(spec.source).toBe('gemini');
      expect(spec.selectedModulePaths).toEqual(['modules/senior_high/grade_11/math/sh-11-math-01-03.json']);
      expect(spec.bankUnitIds).toEqual(['MA-11-VEC']);
      expect(spec.usage?.promptTokens).toBe(700);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
