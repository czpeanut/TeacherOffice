import yaml from 'js-yaml';
import oleqsIndex from './oleqsIndex.json' with { type: 'json' };

export interface OleqsBankFileMeta {
  path: string;
  filename: string;
  yearRoc: string;
  city: string;
  school: string;
  subject: string;
  grade: string;
  semester: string;
  examSeq: string;
}

export interface OleqsOption {
  label: string;
  content: string;
}

export interface OleqsQuestion {
  id: string;
  section?: number;
  number?: number;
  type: string;
  stem: string;
  options?: OleqsOption[];
  answer?: string[];
  solution?: string;
  tags?: {
    textbook?: string;
    chapter?: {
      publisher?: string;
      book?: string;
      subject?: string;
      code?: string;
      title?: string;
      chapter?: string;
    };
  };
  documentTitle?: string;
}

export interface OleqsBankDocument {
  title: string;
  school: string;
  grade: number | string;
  subject: string;
  questions: OleqsQuestion[];
}

export function parseOleqsFilename(path: string): OleqsBankFileMeta {
  const filename = path.split('/').pop() ?? path;
  // e.g. doc_111_台中_五權_數學_g8s1e1.yaml or doc_113_高雄_鼎金_社會_地理_g7s1e1.yaml
  const m = filename.match(/^doc_(\d+)_([^_]+)_([^_]+)_(.+)_g(\d+)s(\d+)e(\d+)\.yaml$/);
  if (m) {
    return {
      path,
      filename,
      yearRoc: m[1],
      city: m[2],
      school: m[3],
      subject: m[4],
      grade: m[5],
      semester: m[6],
      examSeq: m[7],
    };
  }
  return {
    path,
    filename,
    yearRoc: '',
    city: '',
    school: filename.replace(/\.yaml$/, ''),
    subject: '',
    grade: '',
    semester: '',
    examSeq: '',
  };
}

export async function listOleqsBankFiles(repo = 'czpeanut/OLE-QS'): Promise<OleqsBankFileMeta[]> {
  if (repo === 'czpeanut/OLE-QS' && Array.isArray(oleqsIndex)) {
    return (oleqsIndex as string[]).map((p) => parseOleqsFilename(p));
  }

  const res = await fetch(`https://api.github.com/repos/${repo}/git/trees/HEAD?recursive=1`);
  if (!res.ok) {
    throw new Error(`無法讀取 GitHub 題庫 (${repo})：HTTP ${res.status}`);
  }
  const data = (await res.json()) as { tree?: Array<{ path: string; type: string }> };
  const files = (data.tree ?? [])
    .filter((item) => item.type === 'blob' && item.path.startsWith('data/bank/') && item.path.endsWith('.yaml'))
    .map((item) => parseOleqsFilename(item.path));

  return files;
}

export async function fetchOleqsBankDocument(
  repo: string,
  path: string,
): Promise<OleqsBankDocument> {
  const encodedPath = path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const res = await fetch(`https://raw.githubusercontent.com/${repo}/HEAD/${encodedPath}`);
  if (!res.ok) {
    throw new Error(`無法下載題庫檔案 ${path}：HTTP ${res.status}`);
  }
  const text = await res.text();
  const parsed = yaml.load(text) as {
    document?: { title?: string; school?: string; grade?: number | string; subject?: string };
    questions?: OleqsQuestion[];
  };

  const docTitle = parsed?.document?.title ?? path;
  const questions = (parsed?.questions ?? []).map((q) => ({
    ...q,
    documentTitle: docTitle,
  }));

  return {
    title: docTitle,
    school: parsed?.document?.school ?? '',
    grade: parsed?.document?.grade ?? '',
    subject: parsed?.document?.subject ?? '數學',
    questions,
  };
}

export function parseStemWithInlineMath(stem: string): Array<Record<string, unknown>> {
  const nodes: Array<Record<string, unknown>> = [];
  const parts = stem.split(/(\$\$[^$\n]+\$\$|\$[^$\n]+\$)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
      nodes.push({
        type: 'mathInline',
        attrs: { latex: part.slice(2, -2).trim(), chemistry: false },
      });
    } else if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      nodes.push({
        type: 'mathInline',
        attrs: { latex: part.slice(1, -1).trim(), chemistry: false },
      });
    } else {
      nodes.push({ type: 'text', text: part });
    }
  }
  return nodes.length > 0 ? nodes : [{ type: 'text', text: '' }];
}

export function oleqsQuestionToTipTapNode(q: OleqsQuestion): Record<string, unknown> {
  const content: Array<Record<string, unknown>> = [
    {
      type: 'paragraph',
      content: parseStemWithInlineMath(q.stem || ''),
    },
  ];

  const answers = q.answer ?? [];
  if (Array.isArray(q.options) && q.options.length > 0) {
    content.push({
      type: 'choices',
      attrs: {
        multiple: q.type === 'multiple',
        columns: q.options.every((o) => o.content.length < 18) ? 4 : 2,
        items: q.options.map((opt, idx) => ({
          id: `opt-${idx}`,
          text: opt.content.replace(/\$/g, ''),
          isCorrect: answers.includes(opt.label),
        })),
      },
    });
  } else {
    content.push({
      type: 'answerSpace',
      attrs: { mode: 'lines', amount: 3 },
    });
  }

  if (answers.length > 0 || q.solution) {
    const shortAns = answers.join(', ');
    content.push({
      type: 'solution',
      attrs: { teacherOnly: true, shortAnswer: shortAns },
      content: [
        {
          type: 'paragraph',
          content: parseStemWithInlineMath(
            q.solution || `參考答案：${shortAns}（來源：${q.documentTitle ?? q.id}）`,
          ),
        },
      ],
    });
  }

  return {
    type: 'exercise',
    attrs: {
      id: `oleqs-${q.id}-${Math.random().toString(36).slice(2, 6)}`,
      tags: [q.tags?.textbook, q.tags?.chapter?.title].filter(Boolean),
    },
    content,
  };
}

export function drawRandomQuestions<T>(items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.max(0, Math.min(count, copy.length)));
}
