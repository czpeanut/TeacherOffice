import mammoth from 'mammoth';
import type { ChapterDoc } from '@lectern/model';

export async function importDocxToChapterDoc(
  arrayBuffer: ArrayBuffer,
  title = '匯入的 Word 講義',
): Promise<ChapterDoc> {
  const result = await mammoth.extractRawText({ arrayBuffer });
  const lines = result.value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const content = lines.map((line) => ({
    type: 'paragraph' as const,
    content: [{ type: 'text' as const, text: line }],
  }));

  return {
    schemaVersion: 1,
    id: `ch-${Date.now().toString(36)}`,
    title,
    type: 'doc',
    content,
  };
}
