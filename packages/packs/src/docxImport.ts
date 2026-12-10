import mammoth from 'mammoth';
import CFB from 'cfb';
import JSZip from 'jszip';
import type { ChapterDoc } from '@lectern/model';
import { ommlToLatex } from './ommlToLatex.js';
import { mathTypeOleToLatex } from './mtefToLatex.js';

type JsonNode = Record<string, unknown>;

/** Equations lifted out of document.xml before mammoth runs (mammoth drops OMML). */
export interface DocxMathTable {
  /** LaTeX of each OMML equation, indexed by placeholder number. */
  equations: Array<{ latex: string; display: boolean }>;
  /** MathType / Equation Editor 3.0 OLE objects that could not be decoded (kept as images, flagged). */
  mathTypeCount: number;
  /** MathType / Equation Editor 3.0 objects decoded from their MTEF data into LaTeX. */
  mathTypeConverted: number;
}

export interface WordImportReport {
  ommlEquations: number;
  /** MathType objects that could not be converted (flagged for review). */
  mathTypeObjects: number;
  /** MathType objects converted to LaTeX. */
  mathTypeConverted: number;
}

// Private-use delimiters so placeholders can never collide with real document text.
const PH_OPEN = '\uE000';
const PH_CLOSE = '\uE001';
const PLACEHOLDER = /\uE000(LMI|LMB|LMT)(\d+)\uE001/g;
export const MATHTYPE_FLAG_TEXT = '［MathType 公式：請重新輸入］';

function placeholderRun(kind: 'LMI' | 'LMB', index: number): string {
  return `<w:r><w:t xml:space="preserve">${PH_OPEN}${kind}${index}${PH_CLOSE}</w:t></w:r>`;
}

/**
 * Replace OMML equations in word/document.xml with text placeholders and flag MathType OLE objects,
 * so that mammoth's HTML keeps their exact position in the text flow.
 */
export function extractDocumentMath(
  documentXml: string,
  /** LaTeX of decoded MathType OLE objects, keyed by the relationship id of their embedding. */
  mathTypeLatex: ReadonlyMap<string, string> = new Map(),
): { xml: string; math: DocxMathTable } {
  const equations: DocxMathTable['equations'] = [];
  let mathTypeCount = 0;
  let mathTypeConverted = 0;
  let xml = documentXml;

  // Word 2010+ may wrap equations in mc:AlternateContent; mammoth only reads the Fallback branch.
  xml = xml.replace(/<mc:AlternateContent\b[\s\S]*?<\/mc:AlternateContent>/g, (block) => {
    const choice = block.match(/<mc:Choice\b[\s\S]*?<\/mc:Choice>/)?.[0] ?? '';
    if (!/<m:oMath\b/.test(choice)) return block;
    return choice.replace(/^<mc:Choice\b[^>]*>/, '').replace(/<\/mc:Choice>$/, '');
  });

  // Display equations: <m:oMathPara> may hold several <m:oMath> (one per line).
  xml = xml.replace(/<m:oMathPara\b[^>]*>([\s\S]*?)<\/m:oMathPara>/g, (_, inner: string) => {
    const parts = inner.match(/<m:oMath\b[^>]*>[\s\S]*?<\/m:oMath>/g) ?? [];
    return parts
      .map((part) => {
        equations.push({ latex: ommlToLatex(part), display: true });
        return placeholderRun('LMB', equations.length - 1);
      })
      .join('');
  });

  // Inline equations
  xml = xml.replace(/<m:oMath\b[^>]*>[\s\S]*?<\/m:oMath>/g, (part) => {
    equations.push({ latex: ommlToLatex(part), display: false });
    return placeholderRun('LMI', equations.length - 1);
  });

  // MathType / Equation Editor OLE objects: decoded ones become equations; the rest keep their
  // preview image plus a visible flag in the same run.
  xml = xml.replace(/<w:object\b[\s\S]*?<\/w:object>/g, (obj) => {
    if (!/ProgID="(?:Equation\.(?:DSMT\d*|3)|MathType[^"]*)"/i.test(obj)) return obj;
    const relId = obj.match(/<o:OLEObject\b[^>]*\br:id="([^"]+)"/)?.[1];
    const latex = relId ? mathTypeLatex.get(relId) : undefined;
    if (latex) {
      equations.push({ latex, display: false });
      mathTypeConverted += 1;
      return `<w:t xml:space="preserve">${PH_OPEN}LMI${equations.length - 1}${PH_CLOSE}</w:t>`;
    }
    const index = mathTypeCount;
    mathTypeCount += 1;
    return `<w:t xml:space="preserve">${PH_OPEN}LMT${index}${PH_CLOSE}</w:t>${obj}`;
  });

  return { xml, math: { equations, mathTypeCount, mathTypeConverted } };
}

async function preprocessDocx(arrayBuffer: ArrayBuffer): Promise<{ buffer: ArrayBuffer; math: DocxMathTable }> {
  const empty: DocxMathTable = { equations: [], mathTypeCount: 0, mathTypeConverted: 0 };
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(arrayBuffer);
  } catch {
    return { buffer: arrayBuffer, math: empty };
  }
  const docFile = zip.file('word/document.xml');
  if (!docFile) return { buffer: arrayBuffer, math: empty };
  const original = await docFile.async('string');
  const { xml, math } = extractDocumentMath(original, await decodeMathTypeObjects(zip, original));
  if (xml === original) return { buffer: arrayBuffer, math };
  zip.file('word/document.xml', xml);
  const buffer = await zip.generateAsync({ type: 'arraybuffer' });
  return { buffer, math };
}

/** Decodes every MathType OLE embedding referenced by document.xml; returns LaTeX keyed by r:id. */
async function decodeMathTypeObjects(zip: JSZip, documentXml: string): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const ids = Array.from(
    documentXml.matchAll(/<o:OLEObject\b[^>]*ProgID="(?:Equation\.(?:DSMT\d*|3)|MathType[^"]*)"[^>]*>/gi),
    (m) => m[0].match(/\br:id="([^"]+)"/)?.[1],
  ).filter((id): id is string => Boolean(id));
  if (ids.length === 0) return result;
  const rels = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? '';
  const targets = new Map<string, string>();
  for (const rel of rels.match(/<Relationship\b[^>]*>/g) ?? []) {
    const id = rel.match(/\bId="([^"]+)"/)?.[1];
    const target = rel.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) targets.set(id, target.replace(/^\//, '').replace(/^(?!word\/)/, 'word/'));
  }
  for (const id of new Set(ids)) {
    const path = targets.get(id);
    const file = path ? zip.file(path) : null;
    if (!file) continue;
    const latex = mathTypeOleToLatex(await file.async('uint8array'));
    if (latex) result.set(id, latex);
  }
  return result;
}

/** Notice for the teacher after import; null when nothing needs attention. */
export function describeWordImportReport(report: WordImportReport): string | null {
  if (report.mathTypeObjects === 0) return null;
  const total = report.ommlEquations + report.mathTypeConverted;
  const converted = total > 0 ? `已自動轉換 ${total} 個公式。` : '';
  return `${converted}另有 ${report.mathTypeObjects} 個 MathType 公式無法直接轉換，已保留為圖片並以黃底標示「${MATHTYPE_FLAG_TEXT}」，請以公式工具重新輸入。`;
}

/** mammoth reads `arrayBuffer` in browsers but `buffer` in Node; pass both. */
function mammothInput(arrayBuffer: ArrayBuffer): { arrayBuffer: ArrayBuffer } {
  const input: Record<string, unknown> = { arrayBuffer };
  const NodeBuffer = (globalThis as { Buffer?: { from(b: ArrayBuffer): unknown } }).Buffer;
  if (NodeBuffer) input.buffer = NodeBuffer.from(arrayBuffer);
  return input as { arrayBuffer: ArrayBuffer };
}

/**
 * Lightweight HTML-to-ProseMirror/TipTap JSON converter that works in both Browser and Node.
 */
export function htmlToTipTapContent(html: string, math?: DocxMathTable): JsonNode[] {
  const blocks: JsonNode[] = [];
  // Normalize line breaks
  const cleaned = html.replace(/\r?\n/g, ' ');

  // Match top-level block tags: h1-h3, p, ul, ol, table
  const blockRegex = /<(h[1-3]|p|ul|ol|table)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(cleaned)) !== null) {
    const tag = match[1].toLowerCase();
    const inner = match[2];

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const level = Number(tag[1]);
      blocks.push({
        type: 'heading',
        attrs: { level },
        content: parseInlineHtml(inner, math),
      });
    } else if (tag === 'p') {
      blocks.push(...paragraphToBlocks(inner, math));
    } else if (tag === 'ul' || tag === 'ol') {
      const listType = tag === 'ul' ? 'bulletList' : 'orderedList';
      const items: JsonNode[] = [];
      const liRegex = /<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRegex.exec(inner)) !== null) {
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInlineHtml(liMatch[1], math) }],
        });
      }
      if (items.length > 0) {
        blocks.push({ type: listType, content: items });
      }
    } else if (tag === 'table') {
      const rows: JsonNode[] = [];
      const trRegex = /<tr(?:\s[^>]*)?>([\s\S]*?)<\/tr>/gi;
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRegex.exec(inner)) !== null) {
        const cells: JsonNode[] = [];
        const cellRegex = /<(td|th)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
        let cellMatch: RegExpExecArray | null;
        while ((cellMatch = cellRegex.exec(trMatch[1])) !== null) {
          const cellType = cellMatch[1].toLowerCase() === 'th' ? 'tableHeader' : 'tableCell';
          cells.push({
            type: cellType,
            content: [{ type: 'paragraph', content: parseInlineHtml(cellMatch[2], math) }],
          });
        }
        if (cells.length > 0) {
          rows.push({ type: 'tableRow', content: cells });
        }
      }
      if (rows.length > 0) {
        blocks.push({ type: 'table', content: rows });
      }
    }
  }

  return blocks;
}

/**
 * A Word paragraph may contain display equations and images (TipTap images are block nodes),
 * so split it: text runs → paragraph, display equation → mathBlock, image → image block.
 */
function paragraphToBlocks(inner: string, math?: DocxMathTable): JsonNode[] {
  const out: JsonNode[] = [];
  let pending = '';
  const flushText = (force = false) => {
    const inline = parseInlineHtml(pending, math);
    const hasContent = inline.some((n) => n.type !== 'text' || String(n.text).trim() !== '');
    if (hasContent || (force && out.length === 0)) {
      out.push({ type: 'paragraph', content: inline.length > 0 ? inline : [{ type: 'text', text: '' }] });
    }
    pending = '';
  };
  const splitter = /<img[^>]+src="([^"]+)"[^>]*>|\uE000LMB(\d+)\uE001/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = splitter.exec(inner)) !== null) {
    pending += inner.slice(last, m.index);
    last = m.index + m[0].length;
    if (m[1]) {
      flushText();
      out.push({ type: 'image', attrs: { src: m[1] } });
    } else {
      const eq = math?.equations[Number(m[2])];
      if (!eq) continue;
      flushText();
      out.push({ type: 'mathBlock', attrs: { latex: eq.latex, numbered: false } });
    }
  }
  pending += inner.slice(last);
  flushText(true);
  return out;
}

function parseInlineHtml(html: string, math?: DocxMathTable): JsonNode[] {
  const nodes: JsonNode[] = [];
  // Known formatting tags | any other tag (ignored, e.g. <p>, <a>, <span>) | text
  const tokenRegex = /<(\/?)([a-z0-9]+)\b[^>]*>|([^<]+)/gi;
  const MARK_BY_TAG: Record<string, string> = {
    strong: 'bold', b: 'bold', em: 'italic', i: 'italic', u: 'underline', s: 'strike',
    sup: 'superscript', sub: 'subscript',
  };
  const activeMarks: string[] = [];
  let needsSeparator = false;
  let m: RegExpExecArray | null;

  while ((m = tokenRegex.exec(html)) !== null) {
    const tagName = m[2]?.toLowerCase();
    let text = m[3];
    if (tagName) {
      const mark = MARK_BY_TAG[tagName];
      if (mark) {
        if (m[1]) removeMark(activeMarks, mark);
        else activeMarks.push(mark);
      } else if (nodes.length > 0 && (tagName === 'br' || (m[1] && tagName === 'p'))) {
        // Paragraph/line boundaries inside a cell or list item become a space.
        needsSeparator = true;
      }
      continue;
    }
    if (text && needsSeparator) {
      text = ` ${text}`;
      needsSeparator = false;
    }
    if (text) {
      const decoded = decodeHtmlEntities(text);
      const pushText = (value: string, extraMarks: JsonNode[] = []) => {
        if (value.length === 0) return;
        const node: JsonNode = { type: 'text', text: value };
        const marks = [...Array.from(new Set(activeMarks)).map((type) => ({ type })), ...extraMarks];
        if (marks.length > 0) node.marks = marks;
        nodes.push(node);
      };
      let last = 0;
      PLACEHOLDER.lastIndex = 0;
      let pm: RegExpExecArray | null;
      while ((pm = PLACEHOLDER.exec(decoded)) !== null) {
        pushText(decoded.slice(last, pm.index));
        last = pm.index + pm[0].length;
        if (pm[1] === 'LMT') {
          pushText(MATHTYPE_FLAG_TEXT, [{ type: 'highlight', attrs: { color: '#fde68a' } }]);
          continue;
        }
        const eq = math?.equations[Number(pm[2])];
        if (eq) nodes.push({ type: 'mathInline', attrs: { latex: eq.latex } });
      }
      pushText(decoded.slice(last));
    }
  }

  return nodes;
}

function removeMark(marks: string[], target: string) {
  const idx = marks.lastIndexOf(target);
  if (idx !== -1) marks.splice(idx, 1);
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Extract readable text from legacy Word 97-2003 (.doc) OLE2 Compound File Binary.
 */
export function extractTextFromLegacyDoc(arrayBuffer: ArrayBuffer): string[] {
  const bytes = new Uint8Array(arrayBuffer);
  const cfb = CFB.read(bytes, { type: 'array' });
  const wordStream = CFB.find(cfb, 'WordDocument');
  if (!wordStream || !wordStream.content) {
    throw new Error('無效的 .doc 檔案：找不到 WordDocument 資料流');
  }

  const buf = new Uint8Array(wordStream.content);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  // Check Word FIB magic (0xA5EC)
  const wIdent = buf.length >= 2 ? view.getUint16(0, true) : 0;
  if (wIdent !== 0xa5ec) {
    // Fallback: could be RTF or plain text saved as .doc
    const asText = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    return asText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }

  // Read FIB base: fcMin (offset 0x18, uint32) & fcMac (offset 0x1C, uint32)
  const fcMin = buf.length > 0x1c ? view.getUint32(0x18, true) : 0x200;
  const fcMac = buf.length > 0x20 ? view.getUint32(0x1c, true) : buf.length;
  const start = Math.min(Math.max(fcMin, 0), buf.length);
  const end = Math.min(Math.max(fcMac, start), buf.length);
  const textSlice = buf.subarray(start, end);

  // Detect if textSlice is primarily UTF-16LE (many 0x00 high bytes for ASCII or CJK) or CP950/single-byte
  let nullOddCount = 0;
  for (let i = 1; i < Math.min(textSlice.length, 400); i += 2) {
    if (textSlice[i] === 0) nullOddCount += 1;
  }

  let decoded = '';
  if (nullOddCount > Math.min(textSlice.length, 400) * 0.15) {
    decoded = new TextDecoder('utf-16le', { fatal: false }).decode(textSlice);
  } else {
    try {
      decoded = new TextDecoder('big5', { fatal: false }).decode(textSlice);
    } catch {
      decoded = new TextDecoder('utf-8', { fatal: false }).decode(textSlice);
    }
  }

  // Word uses \r (0x0D) for paragraphs and \x07 for table cells
  let cleaned = '';
  for (let i = 0; i < decoded.length; i++) {
    const code = decoded.charCodeAt(i);
    if (code === 7) {
      cleaned += '\t';
    } else if (code === 10 || code === 13 || code >= 32) {
      cleaned += decoded[i];
    }
  }
  return cleaned
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export async function importWordFileToChapterDoc(
  arrayBuffer: ArrayBuffer,
  filename: string,
): Promise<ChapterDoc> {
  return (await importWordFileWithReport(arrayBuffer, filename)).doc;
}

/** Same as importWordFileToChapterDoc, plus counts of converted OMML equations and flagged MathType objects. */
export async function importWordFileWithReport(
  arrayBuffer: ArrayBuffer,
  filename: string,
): Promise<{ doc: ChapterDoc; report: WordImportReport }> {
  const report: WordImportReport = { ommlEquations: 0, mathTypeObjects: 0, mathTypeConverted: 0 };
  const title = filename.replace(/\.(docx|doc)$/i, '') || '匯入的 Word 文件';
  const lower = filename.toLowerCase();

  if (lower.endsWith('.doc')) {
    const lines = extractTextFromLegacyDoc(arrayBuffer);
    const content = lines.map((line) => ({
      type: 'paragraph' as const,
      content: [{ type: 'text' as const, text: line }],
    }));
    return {
      doc: {
        schemaVersion: 1,
        id: `ch-${Date.now().toString(36)}`,
        title,
        type: 'doc',
        content: content.length > 0 ? content : [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }],
      },
      report,
    };
  }

  // .docx: lift OMML equations out first (mammoth drops them), then mammoth HTML conversion
  // (preserves headings, bold, italic, underline, lists, tables, images).
  const { buffer, math } = await preprocessDocx(arrayBuffer);
  report.ommlEquations = math.equations.length - math.mathTypeConverted;
  report.mathTypeObjects = math.mathTypeCount;
  report.mathTypeConverted = math.mathTypeConverted;
  const result = await mammoth.convertToHtml(mammothInput(buffer));
  const parsedBlocks = htmlToTipTapContent(result.value, math);

  if (parsedBlocks.length === 0) {
    const fallback = await mammoth.extractRawText(mammothInput(arrayBuffer));
    const lines = fallback.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return {
      doc: {
        schemaVersion: 1,
        id: `ch-${Date.now().toString(36)}`,
        title,
        type: 'doc',
        content: lines.map((line) => ({
          type: 'paragraph' as const,
          content: [{ type: 'text' as const, text: line }],
        })),
      },
      report,
    };
  }

  return {
    doc: {
      schemaVersion: 1,
      id: `ch-${Date.now().toString(36)}`,
      title,
      type: 'doc',
      content: parsedBlocks as ChapterDoc['content'],
    },
    report,
  };
}

/**
 * Backward-compatible alias for CLI & existing callers.
 */
export async function importDocxToChapterDoc(
  arrayBuffer: ArrayBuffer,
  title = '匯入的 Word 講義',
): Promise<ChapterDoc> {
  return importWordFileToChapterDoc(arrayBuffer, `${title}.docx`);
}
