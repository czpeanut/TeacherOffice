import { renderMathToHtml } from '@lectern/math';
import type { ChapterDoc, LayoutPreset, ProjectMeta } from '@lectern/model';

export type PrintEdition = 'student' | 'teacher' | 'answer-sheet';

export interface PrintRenderOptions {
  edition: PrintEdition;
  layout?: LayoutPreset;
  chineseVertical?: boolean;
}

interface GenericNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type: string }>;
  content?: GenericNode[];
}

export function getPrintCss(options: PrintRenderOptions): string {
  const layout = options.layout ?? 'handout';
  const isB4 = layout === 'exam-b4';
  const isTwoCol = layout === 'exam-a4' || layout === 'exam-b4';
  const pageSize = isB4 ? 'B4 landscape' : layout === 'booklet' ? 'A5 portrait' : 'A4 portrait';

  return `
    @page {
      size: ${pageSize};
      margin: 14mm 14mm 16mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", "DFYuanMedium", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
      color: #111827;
      font-size: 10.5pt;
      line-height: 1.55;
      margin: 0;
      padding: 0;
      ${options.chineseVertical ? 'writing-mode: vertical-rl;' : ''}
    }
    .lectern-doc {
      ${isTwoCol ? 'column-count: 2; column-gap: 9mm; column-rule: 0.5pt solid #cbd5e1;' : ''}
    }
    .exam-header {
      column-span: all;
      border: 1.5pt solid #111827;
      padding: 8px 12px;
      margin-bottom: 12px;
    }
    .exam-header-title { text-align: center; font-weight: 700; font-size: 13pt; }
    .exam-header-sub { text-align: center; font-weight: 600; font-size: 11pt; margin-top: 2px; }
    .exam-student-row {
      display: flex;
      justify-content: space-between;
      border-top: 0.75pt solid #475569;
      margin-top: 6px;
      padding-top: 4px;
      font-size: 9.5pt;
    }
    .block-example, .block-exercise, .block-question-group {
      break-inside: avoid;
      page-break-inside: avoid;
      margin-bottom: 10px;
    }
    .block-badge {
      display: inline-block;
      font-weight: 700;
      border: 1pt solid #111827;
      padding: 0 5px;
      margin-right: 6px;
      font-size: 9.5pt;
    }
    .cloze-blank {
      display: inline-block;
      min-width: 3.5em;
      border-bottom: 1pt solid #111827;
      text-align: center;
      margin: 0 3px;
    }
    .cloze-answer {
      display: inline-block;
      border-bottom: 1pt solid #b91c1c;
      color: #b91c1c;
      font-weight: 700;
      padding: 0 4px;
      margin: 0 3px;
    }
    .choices-grid {
      display: grid;
      gap: 4px 10px;
      margin: 4px 0 6px 0;
    }
    .choice-correct { font-weight: 700; text-decoration: underline; }
    .solution-box {
      border-left: 2pt solid #334155;
      background: #f8fafc;
      padding: 4px 8px;
      margin-top: 4px;
      font-family: "Microsoft JhengHei", "Noto Sans TC", sans-serif;
      font-size: 9.5pt;
    }
    .answer-space {
      border: 0.5pt dashed #94a3b8;
      margin: 4px 0;
    }
    .callout-box {
      border: 1pt solid #334155;
      border-left-width: 3pt;
      padding: 6px 10px;
      margin: 8px 0;
      break-inside: avoid;
    }
    .page-break {
      break-after: page;
      page-break-after: always;
    }
    .answer-sheet-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
    }
    .answer-sheet-table th, .answer-sheet-table td {
      border: 0.75pt solid #111827;
      padding: 5px 8px;
      text-align: left;
      font-size: 10pt;
    }
    .footer-credit {
      margin-top: 14px;
      text-align: right;
      font-size: 8.5pt;
      color: #475569;
    }
  `;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderNodeToHtml(
  node: GenericNode,
  options: PrintRenderOptions,
  counters: { example: number; exercise: number },
): string {
  if (node.type === 'text') {
    let text = escapeHtml(node.text ?? '');
    for (const m of node.marks ?? []) {
      if (m.type === 'bold') text = `<strong>${text}</strong>`;
      else if (m.type === 'italic') text = `<em>${text}</em>`;
      else if (m.type === 'code') text = `<code>${text}</code>`;
    }
    return text;
  }

  if (node.type === 'mathInline') {
    return renderMathToHtml(String(node.attrs?.latex ?? ''), {
      displayMode: false,
      chemistry: Boolean(node.attrs?.chemistry),
    });
  }

  if (node.type === 'mathBlock') {
    return `<div style="margin:6px 0;text-align:center;">${renderMathToHtml(
      String(node.attrs?.latex ?? ''),
      { displayMode: true, chemistry: Boolean(node.attrs?.chemistry) },
    )}</div>`;
  }

  if (node.type === 'cloze') {
    const idx = node.attrs?.index ? `(${node.attrs.index}) ` : '';
    const answer = escapeHtml(String(node.attrs?.answer ?? ''));
    return options.edition === 'teacher'
      ? `<span class="cloze-answer">${idx}${answer}</span>`
      : `<span class="cloze-blank">${idx}&nbsp;&nbsp;&nbsp;&nbsp;</span>`;
  }

  if (node.type === 'zhuyin') {
    return `<ruby>${escapeHtml(String(node.attrs?.base ?? ''))}<rt>${escapeHtml(
      String(node.attrs?.bopomofo ?? ''),
    )}</rt></ruby>`;
  }

  const childrenHtml = (node.content ?? [])
    .map((child) => renderNodeToHtml(child, options, counters))
    .join('');

  switch (node.type) {
    case 'doc':
      return childrenHtml;
    case 'paragraph':
      return `<p style="margin:3px 0;">${childrenHtml || '&nbsp;'}</p>`;
    case 'heading':
    case 'section': {
      const level = Number(node.attrs?.level ?? 2);
      return `<h${level} style="margin:8px 0 4px 0;">${childrenHtml}</h${level}>`;
    }
    case 'bulletList':
      return `<ul style="margin:4px 0;padding-left:18px;">${childrenHtml}</ul>`;
    case 'orderedList':
      return `<ol style="margin:4px 0;padding-left:18px;">${childrenHtml}</ol>`;
    case 'listItem':
      return `<li>${childrenHtml}</li>`;
    case 'examHeader': {
      const school = escapeHtml(String(node.attrs?.schoolName ?? ''));
      const title = escapeHtml(String(node.attrs?.examTitle ?? ''));
      const subject = escapeHtml(String(node.attrs?.subjectLabel ?? ''));
      const studentRow =
        node.attrs?.showStudentFields !== false
          ? `<div class="exam-student-row"><span>____ 年 ____ 班</span><span>座號：______</span><span>姓名：____________</span></div>`
          : '';
      return `<div class="exam-header"><div class="exam-header-title">${school}</div><div class="exam-header-sub">${title} ${subject}</div>${studentRow}</div>`;
    }
    case 'example': {
      counters.example += 1;
      const title = node.attrs?.title ? ` ${escapeHtml(String(node.attrs.title))}` : '';
      return `<div class="block-example"><span class="block-badge">例題 ${counters.example}</span>${title}${childrenHtml}</div>`;
    }
    case 'exercise': {
      counters.exercise += 1;
      const pts = node.attrs?.points ? `（${node.attrs.points} 分）` : '';
      return `<div class="block-exercise"><span class="block-badge">${counters.exercise}.</span>${pts}${childrenHtml}</div>`;
    }
    case 'questionGroup': {
      const title = node.attrs?.title ? `<strong>${escapeHtml(String(node.attrs.title))}</strong>` : '';
      return `<div class="block-question-group">${title}${childrenHtml}</div>`;
    }
    case 'choices': {
      const cols = Number(node.attrs?.columns ?? 2);
      const items = (node.attrs?.items as Array<{ text?: string; isCorrect?: boolean }>) ?? [];
      const listHtml = items
        .map((item, idx) => {
          const label = `(${String.fromCharCode(65 + idx)})`;
          const cls = options.edition === 'teacher' && item.isCorrect ? 'choice-correct' : '';
          return `<div class="${cls}">${label} ${escapeHtml(item.text ?? '')}</div>`;
        })
        .join('');
      return `<div class="choices-grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr));">${listHtml}</div>`;
    }
    case 'solution':
      if (options.edition === 'student') return '';
      return `<div class="solution-box"><strong>【詳解】</strong>${childrenHtml}</div>`;
    case 'answerSpace': {
      if (options.edition === 'teacher') return '';
      const amount = Number(node.attrs?.amount ?? 4);
      const heightPx = Math.max(amount, 1) * 24;
      return `<div class="answer-space" style="height:${heightPx}px;"></div>`;
    }
    case 'callout':
      return `<div class="callout-box">${
        node.attrs?.title ? `<strong>${escapeHtml(String(node.attrs.title))}</strong>` : ''
      }${childrenHtml}</div>`;
    case 'figure': {
      const svg = String(node.attrs?.svgMarkup ?? '');
      const caption = node.attrs?.caption ? `<figcaption>${escapeHtml(String(node.attrs.caption))}</figcaption>` : '';
      return `<figure style="text-align:center;margin:8px 0;">${svg}${caption}</figure>`;
    }
    case 'pageBreak':
      return `<div class="page-break"></div>`;
    default:
      return childrenHtml;
  }
}

function collectAnswerSheetRows(
  nodes: GenericNode[],
  rows: Array<{ num: number; answer: string }>,
  counter: { n: number },
) {
  for (const node of nodes) {
    if (node.type === 'exercise') {
      counter.n += 1;
      let answer = '';
      for (const child of node.content ?? []) {
        if (child.type === 'solution' && typeof child.attrs?.shortAnswer === 'string' && child.attrs.shortAnswer) {
          answer = child.attrs.shortAnswer;
        } else if (child.type === 'choices' && !answer) {
          const items = (child.attrs?.items as Array<{ isCorrect?: boolean }>) ?? [];
          const letters = items
            .map((it, idx) => (it.isCorrect ? `(${String.fromCharCode(65 + idx)})` : null))
            .filter(Boolean);
          if (letters.length > 0) answer = letters.join('');
        }
      }
      rows.push({ num: counter.n, answer: answer || '（詳見教師版）' });
    } else if (Array.isArray(node.content)) {
      collectAnswerSheetRows(node.content, rows, counter);
    }
  }
}

export function renderProjectToPrintHtml(
  project: ProjectMeta,
  chapters: ChapterDoc[],
  options: PrintRenderOptions,
): string {
  const css = getPrintCss(options);

  if (options.edition === 'answer-sheet') {
    const rows: Array<{ num: number; answer: string }> = [];
    const counter = { n: 0 };
    for (const ch of chapters) {
      collectAnswerSheetRows(ch.content as GenericNode[], rows, counter);
    }
    const tableRows = rows
      .map((r) => `<tr><td>第 ${r.num} 題</td><td>${escapeHtml(r.answer)}</td></tr>`)
      .join('');
    return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${escapeHtml(
      project.name,
    )} - 答案卷</title><style>${css}</style></head><body><h2>${escapeHtml(
      project.name,
    )} — 獨立簡答表</h2><table class="answer-sheet-table"><thead><tr><th>題號</th><th>參考答案</th></tr></thead><tbody>${tableRows}</tbody></table></body></html>`;
  }

  const counters = { example: 0, exercise: 0 };
  const bodyHtml = chapters
    .map((ch) =>
      renderNodeToHtml(
        { type: 'doc', content: ch.content as GenericNode[] },
        options,
        counters,
      ),
    )
    .join('\n');

  const credit = project.authorCredit
    ? `<div class="footer-credit">${escapeHtml(project.authorCredit)}</div>`
    : '';

  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${escapeHtml(
    project.name,
  )}</title><style>${css}</style></head><body><div class="lectern-doc">${bodyHtml}</div>${credit}</body></html>`;
}
