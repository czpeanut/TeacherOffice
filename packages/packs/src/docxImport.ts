import mammoth from 'mammoth';
import CFB from 'cfb';
import type { ChapterDoc } from '@lectern/model';

type JsonNode = Record<string, unknown>;

/**
 * Lightweight HTML-to-ProseMirror/TipTap JSON converter that works in both Browser and Node.
 */
export function htmlToTipTapContent(html: string): JsonNode[] {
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
        content: parseInlineHtml(inner),
      });
    } else if (tag === 'p') {
      const imgMatch = inner.match(/<img[^>]+src="([^"]+)"[^>]*>/i);
      if (imgMatch && inner.replace(/<[^>]+>/g, '').trim() === '') {
        blocks.push({
          type: 'image',
          attrs: { src: imgMatch[1] },
        });
      } else {
        const inline = parseInlineHtml(inner);
        blocks.push({
          type: 'paragraph',
          content: inline.length > 0 ? inline : [{ type: 'text', text: '' }],
        });
      }
    } else if (tag === 'ul' || tag === 'ol') {
      const listType = tag === 'ul' ? 'bulletList' : 'orderedList';
      const items: JsonNode[] = [];
      const liRegex = /<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRegex.exec(inner)) !== null) {
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInlineHtml(liMatch[1]) }],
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
            content: [{ type: 'paragraph', content: parseInlineHtml(cellMatch[2]) }],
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

function parseInlineHtml(html: string): JsonNode[] {
  const nodes: JsonNode[] = [];
  const tokenRegex = /(<\/?(?:strong|b|em|i|u|s|sup|sub|br)\b[^>]*>)|([^<]+)/gi;
  const activeMarks: string[] = [];
  let m: RegExpExecArray | null;

  while ((m = tokenRegex.exec(html)) !== null) {
    const tag = m[1];
    const text = m[2];
    if (tag) {
      const lower = tag.toLowerCase();
      if (lower.startsWith('<strong') || lower.startsWith('<b')) activeMarks.push('bold');
      else if (lower.startsWith('</strong') || lower.startsWith('</b')) removeMark(activeMarks, 'bold');
      else if (lower.startsWith('<em') || lower.startsWith('<i')) activeMarks.push('italic');
      else if (lower.startsWith('</em') || lower.startsWith('</i')) removeMark(activeMarks, 'italic');
      else if (lower.startsWith('<u')) activeMarks.push('underline');
      else if (lower.startsWith('</u')) removeMark(activeMarks, 'underline');
      else if (lower.startsWith('<s')) activeMarks.push('strike');
      else if (lower.startsWith('</s')) removeMark(activeMarks, 'strike');
      else if (lower.startsWith('<sup')) activeMarks.push('superscript');
      else if (lower.startsWith('</sup')) removeMark(activeMarks, 'superscript');
      else if (lower.startsWith('<sub')) activeMarks.push('subscript');
      else if (lower.startsWith('</sub')) removeMark(activeMarks, 'subscript');
    } else if (text) {
      const decoded = decodeHtmlEntities(text);
      if (decoded.length > 0) {
        const node: JsonNode = { type: 'text', text: decoded };
        if (activeMarks.length > 0) {
          node.marks = Array.from(new Set(activeMarks)).map((type) => ({ type }));
        }
        nodes.push(node);
      }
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
  const title = filename.replace(/\.(docx|doc)$/i, '') || '匯入的 Word 文件';
  const lower = filename.toLowerCase();

  if (lower.endsWith('.doc')) {
    const lines = extractTextFromLegacyDoc(arrayBuffer);
    const content = lines.map((line) => ({
      type: 'paragraph' as const,
      content: [{ type: 'text' as const, text: line }],
    }));
    return {
      schemaVersion: 1,
      id: `ch-${Date.now().toString(36)}`,
      title,
      type: 'doc',
      content: content.length > 0 ? content : [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }],
    };
  }

  // .docx via mammoth HTML conversion (preserves headings, bold, italic, underline, lists, tables, images)
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const parsedBlocks = htmlToTipTapContent(result.value);

  if (parsedBlocks.length === 0) {
    const fallback = await mammoth.extractRawText({ arrayBuffer });
    const lines = fallback.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return {
      schemaVersion: 1,
      id: `ch-${Date.now().toString(36)}`,
      title,
      type: 'doc',
      content: lines.map((line) => ({
        type: 'paragraph' as const,
        content: [{ type: 'text' as const, text: line }],
      })),
    };
  }

  return {
    schemaVersion: 1,
    id: `ch-${Date.now().toString(36)}`,
    title,
    type: 'doc',
    content: parsedBlocks as ChapterDoc['content'],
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
