import { looksLikeMermaidFlowchart, mermaidToSvg, renderMathToHtml, scopeSvgIds } from '@lectern/math';
import type { ChapterDoc, DocumentStyleTheme, LayoutPreset, ProjectMeta } from '@lectern/model';

export type PrintEdition = 'student' | 'teacher' | 'answer-sheet';

export interface PrintRenderOptions {
  edition: PrintEdition;
  layout?: LayoutPreset;
  theme?: DocumentStyleTheme;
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
  const isTwoCol = layout === 'exam-a4' || layout === 'exam-b4'; // exam-single：A4 單欄
  const pageSize = isB4 ? 'B4 landscape' : layout === 'booklet' ? 'A5 portrait' : 'A4 portrait';

  return `
    @page {
      size: ${pageSize};
      margin: 14mm 14mm 16mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", "DFYuanMedium", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
      color: #000000;
      background: #ffffff;
      font-size: 10.5pt;
      line-height: 1.55;
      margin: 0;
      padding: 0;
      ${options.chineseVertical ? 'writing-mode: vertical-rl;' : ''}
    }
    .lectern-doc {
      ${isTwoCol ? 'column-count: 2; column-gap: 9mm; column-rule: 0.75pt solid #334155;' : ''}
    }
    .exam-header {
      column-span: all;
      border: 1.5pt solid #000000;
      padding: 8px 12px;
      margin-bottom: 12px;
      background: #ffffff;
    }
    .exam-header-title { text-align: center; font-weight: 700; font-size: 13pt; }
    .exam-header-sub { text-align: center; font-weight: 600; font-size: 11pt; margin-top: 2px; }
    .exam-student-row {
      display: flex;
      justify-content: space-between;
      border-top: 0.75pt solid #000000;
      margin-top: 6px;
      padding-top: 4px;
      font-size: 9.5pt;
    }
    .title-bar {
      column-span: all;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      border-top: 2pt solid #000000;
      border-bottom: 2pt solid #000000;
      padding: 7px 4px;
      margin: 0 0 10px 0;
      background: #ffffff;
      break-after: avoid;
    }
    .title-bar-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .title-bar-unit {
      border: 1.25pt solid #000000;
      padding: 1px 6px;
      font-size: 9pt;
      font-weight: 700;
      background: #ffffff;
    }
    .title-bar-main {
      font-size: 13pt;
      font-weight: 700;
    }
    .title-bar-sub {
      font-size: 9pt;
      color: #111827;
    }
    .subtitle-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      border-left: 3.5pt solid #000000;
      border-bottom: 1pt solid #000000;
      padding: 3px 8px;
      margin: 10px 0 6px 0;
      background: #ffffff;
      break-after: avoid;
    }
    .subtitle-bar-left {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .subtitle-bar-tag {
      border: 1pt solid #000000;
      padding: 0 5px;
      font-size: 9pt;
      font-weight: 700;
    }
    .subtitle-bar-main {
      font-size: 11pt;
      font-weight: 700;
    }
    .subtitle-bar-note {
      font-size: 9pt;
      color: #334155;
    }
    .lectern-table thead { display: table-header-group; }
    .lectern-table tr { break-inside: avoid; page-break-inside: avoid; }
    .block-example, .block-exercise, .block-question-group {
      break-inside: avoid;
      page-break-inside: avoid;
      margin-bottom: 10px;
    }
    .block-example {
      border: 0.75pt solid #000000;
      border-left: 3pt solid #000000;
      padding: 6px 10px;
      background: #ffffff;
    }
    .block-badge {
      display: inline-block;
      font-weight: 700;
      border: 1pt solid #000000;
      background: #ffffff;
      color: #000000;
      padding: 0 5px;
      margin-right: 6px;
      font-size: 9.5pt;
    }
    .cloze-blank {
      display: inline-block;
      min-width: 3.5em;
      border-bottom: 1pt solid #000000;
      text-align: center;
      margin: 0 3px;
    }
    .cloze-answer {
      display: inline-block;
      border-bottom: 1.5pt double #000000;
      color: #000000;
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
      border: 0.75pt dashed #000000;
      border-left: 2.5pt solid #000000;
      background: #ffffff;
      padding: 4px 8px;
      margin-top: 4px;
      font-family: "Microsoft JhengHei", "Noto Sans TC", sans-serif;
      font-size: 9.5pt;
    }
    .answer-space {
      border: 0.75pt dashed #475569;
      margin: 4px 0;
    }
    .callout-box {
      border: 0.75pt solid #000000;
      border-left: 3.5pt solid #000000;
      background: #ffffff;
      padding: 6px 10px;
      margin: 8px 0;
      break-inside: avoid;
    }
    .callout-box[data-variant="formula"] {
      border: 1.25pt solid #000000;
    }
    .callout-box[data-variant="warning"] {
      border-style: dashed;
      border-left-style: solid;
    }
    .callout-badge {
      display: inline-block;
      border: 0.75pt solid #000000;
      padding: 0 4px;
      font-size: 8.5pt;
      font-weight: 700;
      margin-right: 6px;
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
      border: 0.75pt solid #000000;
      padding: 5px 8px;
      text-align: left;
      font-size: 10pt;
    }
    .footer-credit {
      margin-top: 14px;
      text-align: right;
      font-size: 8.5pt;
      color: #334155;
    }
    .katex-mathml {
      position: absolute;
      clip: rect(1px, 1px, 1px, 1px);
      padding: 0;
      border: 0;
      height: 1px;
      width: 1px;
      overflow: hidden;
    }
    ${
      options.theme === 'magazine'
        ? `
      body { background: #faf7f0; color: #1c1917; font-family: "PMingLiU", "Noto Serif TC", "Times New Roman", serif; }
      .title-bar { border: none; padding: 8px 0; }
      .title-bar-unit { font-size: 24pt; border: none; border-right: 1pt solid #a8a29e; padding-right: 12px; }
      .subtitle-bar { border-left: none; border-bottom: 0.75pt solid #a8a29e; padding: 4px 0; }
      .subtitle-bar-tag { border: none; font-size: 8pt; letter-spacing: 0.1em; color: #78716c; padding: 0; }
      .callout-box { border: none; border-top: 2.5pt double #44403c; border-bottom: 2.5pt double #44403c; padding: 10px 6px; }
      .block-example { border: none; border-bottom: 0.75pt solid #d6d3d1; padding: 6px 0 10px 0; }
      .block-example .block-badge { border: 0.75pt solid #292524; }
    `
        : options.theme === 'notebook'
          ? `
      body { background: #fffefb; color: #0f172a; }
      .title-bar { border: 1.5pt dashed #334155; background: #fef9e7; box-shadow: 3px 3px 0 #1e293b; padding: 8px 12px; }
      .title-bar-unit { background: #fde68a; border: 1.25pt solid #1e293b; }
      .subtitle-bar { border: none; }
      .subtitle-bar-tag { background: #fde68a; border: 1.25pt solid #1e293b; }
      .subtitle-bar-main { background: linear-gradient(transparent 55%, #fde68a 55%); }
      .callout-box { border: 1.5pt solid #1e293b; box-shadow: 2px 2px 0 #1e293b; background: #fffef5; }
      .callout-badge { background: #14b8a6; color: #ffffff; border: 1pt solid #1e293b; }
      .block-example { border: 1.5pt solid #1e293b; box-shadow: 2px 2px 0 #1e293b; background: #fffdf7; }
      .block-example .block-badge { background: #e0f2fe; border: 1.25pt solid #1e293b; }
      .solution-box { border: 1.25pt dashed #0369a1; background: #f0f9ff; }
    `
          : options.theme === 'textbook'
            ? `
      .title-bar { border: 1pt solid #164e63; overflow: hidden; padding: 0; }
      .title-bar-unit { background: #164e63; color: #ffffff; border: none; padding: 10px 14px; }
      .subtitle-bar { border-left: none; border-bottom: 1.5pt solid #155e75; }
      .subtitle-bar-tag { background: #155e75; color: #ffffff; border-color: #155e75; }
      .callout-box { border: 1pt solid #155e75; background: #ecfeff; }
      .callout-badge { background: #155e75; color: #ffffff; border-color: #155e75; }
      .block-example { border: 1pt solid #155e75; background: #ffffff; }
      .block-example .block-badge { background: #164e63; color: #ffffff; border-color: #164e63; }
      .solution-box { border: none; border-left: 3pt solid #0e7490; background: #ecfeff; }
    `
            : options.theme === 'academic'
              ? `
      body { font-family: "PMingLiU", "Noto Serif TC", "Times New Roman", serif; }
      .title-bar { border-top: none; border-bottom: 0.75pt solid #0f172a; padding: 4px 0 6px 0; }
      .title-bar-unit { border: none; }
      .subtitle-bar { border: none; padding: 4px 0; }
      .subtitle-bar-tag { border: none; }
      .callout-box { border: none; border-left: 1.5pt solid #0f172a; padding: 2px 0 2px 10px; }
      .callout-badge { border: none; padding: 0; }
      .block-example { border: none; padding: 4px 0; }
      .block-example .block-badge { border: none; padding: 0; }
      .solution-box { border: none; border-left: 1pt solid #64748b; padding: 2px 0 2px 8px; }
    `
              : `
      .subtitle-bar { border-left: none; border-bottom: 3pt double #000000; padding: 2px 0; }
      .subtitle-bar-tag { background: #000000; color: #ffffff; padding: 1px 10px; }
      .block-example { border: none; border-left: 4pt solid #cbd5e1; padding: 4px 0 4px 12px; }
      .solution-box { border: 1pt dotted #000000; }
    `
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

/** 題庫文字常見的 <u>畫線</u>、<i>、<b>、<br> 保留為 HTML，其餘仍跳脫 */
function allowInlineTags(html: string): string {
  return html
    .replace(/&lt;(\/?)(u|ins|b|strong|i|em)&gt;/g, '<$1$2>')
    .replace(/&lt;br\s*\/?&gt;/g, '<br>');
}

function renderInlineMathInPrint(raw: string): string {
  if (!raw.includes('$')) return allowInlineTags(escapeHtml(raw));
  const regex = /(\$\$[^$\n]+\$\$|\$[^$\n]+\$)/g;
  const tokens: string[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(allowInlineTags(escapeHtml(raw.slice(lastIdx, match.index))));
    }
    const token = match[0];
    const latex = token.startsWith('$$') ? token.slice(2, -2).trim() : token.slice(1, -1).trim();
    tokens.push(renderMathToHtml(latex, { displayMode: false }));
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < raw.length) {
    tokens.push(allowInlineTags(escapeHtml(raw.slice(lastIdx))));
  }
  return tokens.join('');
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
      else if (m.type === 'underline') text = `<u>${text}</u>`;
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
    case 'table': {
      // Leading rows made only of header cells become <thead> so they repeat when the table is split across pages/columns.
      const rows = node.content ?? [];
      let headCount = 0;
      while (
        headCount < rows.length - 1 &&
        (rows[headCount].content ?? []).length > 0 &&
        (rows[headCount].content ?? []).every((cell) => cell.type === 'tableHeader')
      ) {
        headCount += 1;
      }
      const renderRows = (list: GenericNode[]) => list.map((row) => renderNodeToHtml(row, options, counters)).join('');
      const thead = headCount > 0 ? `<thead>${renderRows(rows.slice(0, headCount))}</thead>` : '';
      return `<table class="lectern-table" style="width:100%;border-collapse:collapse;margin:8px 0;font-size:9.5pt;">${thead}<tbody>${renderRows(rows.slice(headCount))}</tbody></table>`;
    }
    case 'tableRow':
      return `<tr>${childrenHtml}</tr>`;
    case 'tableHeader':
      return `<th style="border:0.75pt solid #111827;background:#f1f5f9;padding:5px 8px;text-align:left;font-weight:700;">${childrenHtml}</th>`;
    case 'tableCell':
      return `<td style="border:0.75pt solid #111827;padding:5px 8px;text-align:left;">${childrenHtml}</td>`;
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
    case 'titleBar': {
      const unitLabel = escapeHtml(String(node.attrs?.unitLabel ?? ''));
      const title = escapeHtml(String(node.attrs?.title ?? ''));
      const subtitle = escapeHtml(String(node.attrs?.subtitle ?? ''));
      return `<div class="title-bar"><div class="title-bar-left">${
        unitLabel ? `<span class="title-bar-unit">${unitLabel}</span>` : ''
      }<span class="title-bar-main">${title}</span></div>${
        subtitle ? `<span class="title-bar-sub">${subtitle}</span>` : ''
      }</div>`;
    }
    case 'subtitleBar': {
      const tag = escapeHtml(String(node.attrs?.tag ?? ''));
      const title = renderInlineMathInPrint(String(node.attrs?.title ?? ''));
      const note = renderInlineMathInPrint(String(node.attrs?.note ?? ''));
      return `<div class="subtitle-bar"><div class="subtitle-bar-left">${
        tag ? `<span class="subtitle-bar-tag">${tag}</span>` : ''
      }<span class="subtitle-bar-main">${title}</span></div>${
        note ? `<span class="subtitle-bar-note">${note}</span>` : ''
      }</div>`;
    }
    case 'example': {
      counters.example += 1;
      const title = node.attrs?.title ? ` <strong>${renderInlineMathInPrint(String(node.attrs.title))}</strong>` : '';
      return `<div class="block-example"><span class="block-badge">例題 ${counters.example}</span>${title}${childrenHtml}</div>`;
    }
    case 'exercise': {
      counters.exercise += 1;
      const pts = node.attrs?.points ? `（${node.attrs.points} 分）` : '';
      return `<div class="block-exercise"><span class="block-badge">${counters.exercise}.</span>${pts}${childrenHtml}</div>`;
    }
    case 'questionGroup': {
      const title = node.attrs?.title ? `<strong>${renderInlineMathInPrint(String(node.attrs.title))}</strong>` : '';
      return `<div class="block-question-group">${title}${childrenHtml}</div>`;
    }
    case 'choices': {
      const cols = Number(node.attrs?.columns ?? 2);
      const items = (node.attrs?.items as Array<{ text?: string; isCorrect?: boolean }>) ?? [];
      const listHtml = items
        .map((item, idx) => {
          const label = `(${String.fromCharCode(65 + idx)})`;
          const cls = options.edition === 'teacher' && item.isCorrect ? 'choice-correct' : '';
          return `<div class="${cls}">${label} ${renderInlineMathInPrint(item.text ?? '')}</div>`;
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
    case 'callout': {
      const variant = String(node.attrs?.variant ?? 'concept');
      const badgeMap: Record<string, string> = {
        concept: '觀念框',
        keypoint: '重點整理',
        formula: '核心公式',
        warning: '注意事項',
        'classical-note': '原文注釋',
      };
      const badge = badgeMap[variant] ?? '觀念框';
      const extractText = (n: GenericNode): string =>
        n.type === 'text'
          ? (n.text ?? '')
          : Array.isArray(n.content)
            ? n.content.map(extractText).join(n.type === 'paragraph' ? '' : '\n')
            : '';
      const rawText = extractText(node);
      const bodyHtml = looksLikeMermaidFlowchart(rawText)
        ? `<div style="margin:6px 0;text-align:center;">${mermaidToSvg(rawText)}</div>`
        : childrenHtml;
      return `<div class="callout-box" data-variant="${escapeHtml(variant)}"><div style="margin-bottom:4px;"><span class="callout-badge">${badge}</span>${
        node.attrs?.title ? `<strong>${renderInlineMathInPrint(String(node.attrs.title))}</strong>` : ''
      }</div>${bodyHtml}</div>`;
    }
    case 'figure': {
      const svg = scopeSvgIds(String(node.attrs?.svgMarkup ?? ''));
      const imageUrl = String(node.attrs?.imageDataUrl ?? '');
      const imageWidth = Number(node.attrs?.imageWidth ?? 0);
      const imageStyle =
        imageWidth > 0
          ? `width:${Math.min(100, imageWidth)}%;height:auto;margin:0 auto;display:block;`
          : 'max-width:100%;max-height:240px;margin:0 auto;display:block;';
      const media = svg
        ? svg
        : imageUrl
          ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(String(node.attrs?.caption ?? 'figure'))}" style="${imageStyle}" />`
          : '';
      const caption = node.attrs?.caption ? `<figcaption style="font-size:9pt;color:#475569;margin-top:4px;">${renderInlineMathInPrint(String(node.attrs.caption))}</figcaption>` : '';
      return `<figure style="text-align:center;margin:8px 0;break-inside:avoid;">${media}${caption}</figure>`;
    }
    case 'geoGraph': {
      const svg = String(node.attrs?.svg ?? '');
      const height = Number(node.attrs?.height ?? 300);
      const media = svg
        ? `<div style="height:${height}px;">${svg.replace(/<svg\b/, '<svg style="width:100%;height:100%;"')}</div>`
        : `<div style="height:${height}px;border:1px dashed #94a3b8;"></div>`;
      const caption = node.attrs?.caption ? `<figcaption style="font-size:9pt;color:#475569;margin-top:4px;">${renderInlineMathInPrint(String(node.attrs.caption))}</figcaption>` : '';
      return `<figure style="text-align:center;margin:8px 0;break-inside:avoid;">${media}${caption}</figure>`;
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
      .map(
        (r) =>
          `<tr><td>第 ${r.num} 題</td><td>${renderInlineMathInPrint(r.answer)}</td></tr>`,
      )
      .join('');
    return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${escapeHtml(
      project.name,
    )} - 答案卷</title><link rel="stylesheet" href="./katex/katex.min.css"><style>${css}</style></head><body><div class="lectern-doc"><h2>${escapeHtml(
      project.name,
    )} — 獨立簡答表</h2><table class="answer-sheet-table"><thead><tr><th>題號</th><th>參考答案</th></tr></thead><tbody>${tableRows}</tbody></table></div></body></html>`;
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
  )}</title><link rel="stylesheet" href="./katex/katex.min.css"><style>${css}</style></head><body><div class="lectern-doc">${bodyHtml}</div>${credit}</body></html>`;
}
export * from './layout.js';
