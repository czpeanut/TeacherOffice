import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildAssistedHandoutContent, type TextbookModule } from './modularTextbook.js';

const modulesDir = fileURLToPath(new URL('../../../apps/web/public/textbook-modules/modules', import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : name.endsWith('.json') ? [p] : [];
  });
}

function findSolution(node: unknown): Record<string, unknown> | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const n = node as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] };
  if (n.type === 'solution') return n.attrs;
  for (const c of Array.isArray(node) ? node : (n.content ?? [])) {
    const hit = findSolution(c);
    if (hit) return hit;
  }
  return undefined;
}

describe('textbook worked-example answers', () => {
  it('every worked example has a hand-written answer_md with balanced math', () => {
    const missing: string[] = [];
    let count = 0;
    for (const file of walk(modulesDir)) {
      const mod = JSON.parse(readFileSync(file, 'utf8')) as TextbookModule;
      for (const concept of mod.concepts ?? []) {
        for (const ex of concept.worked_examples ?? []) {
          count += 1;
          const a = ex.answer_md?.trim() ?? '';
          const dollars = (a.match(/(?<!\\)\$/g) ?? []).length;
          if (!a || dollars % 2 !== 0) missing.push(`${mod.id}|${ex.example_id}`);
        }
      }
    }
    expect(count).toBeGreaterThanOrEqual(660);
    expect(missing).toEqual([]);
  });

  it('prefers answer_md over the derived short answer', () => {
    const mod: TextbookModule = {
      id: 'm1',
      version: '1',
      meta: {
        stage: 'senior_high',
        grade: 10,
        semester: '上',
        subject: 'history',
        unit_title: '單元',
        section_code: '1-1',
        section_title: '小節',
        module_type: 'core',
      },
      concepts: [
        {
          concept_id: 'c1',
          title: '觀念一',
          markdown_content: '甲',
          worked_examples: [
            { example_id: 'e1', title: '例1', problem_md: '問題', solution_md: '長篇論述，無明確結論', answer_md: '重點摘要' },
          ],
        },
      ],
      exercises: [],
    };
    const c = buildAssistedHandoutContent([mod], { includeExamples: true, includeBasicExercises: false });
    expect(findSolution(c)?.shortAnswer).toBe('重點摘要');
  });
});
