import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { htmlToTipTapContent, importWordFileWithReport, MATHTYPE_FLAG_TEXT } from './docxImport.js';

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';

// 1x1 transparent PNG
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0),
);

async function buildDocx(body: string, embeddings: Record<string, Uint8Array> = {}): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    'word/_rels/document.xml.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>' +
      Object.keys(embeddings)
        .map(
          (id) =>
            `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="embeddings/${id}.bin"/>`,
        )
        .join('') +
      '</Relationships>',
  );
  zip.file('word/media/image1.png', PNG);
  for (const [id, data] of Object.entries(embeddings)) zip.file(`word/embeddings/${id}.bin`, data);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document ${NS}><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: 'arraybuffer' });
}

const run = (t: string) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;
const mr = (t: string) => `<m:r><m:t>${t}</m:t></m:r>`;

describe('.docx import with equations', () => {
  it('converts inline and display OMML equations into math nodes', async () => {
    const body =
      `<w:p>${run('已知 ')}<m:oMath><m:sSup><m:e>${mr('x')}</m:e><m:sup>${mr('2')}</m:sup></m:sSup>${mr('=4')}</m:oMath>${run('，求 x。')}</w:p>` +
      `<w:p><m:oMathPara><m:oMath><m:f><m:num>${mr('a')}</m:num><m:den>${mr('b')}</m:den></m:f></m:oMath></m:oMathPara></w:p>`;
    const { doc, report } = await importWordFileWithReport(await buildDocx(body), '測試.docx');

    expect(report).toEqual({ ommlEquations: 2, mathTypeObjects: 0, mathTypeConverted: 0 });
    expect(doc.title).toBe('測試');
    const [p, block] = doc.content as Array<{ type: string; attrs?: { latex: string }; content?: Array<Record<string, unknown>> }>;
    expect(p.type).toBe('paragraph');
    expect(p.content).toEqual([
      { type: 'text', text: '已知 ' },
      { type: 'mathInline', attrs: { latex: 'x^{2}=4' } },
      { type: 'text', text: '，求 x。' },
    ]);
    expect(block).toEqual({ type: 'mathBlock', attrs: { latex: '\\dfrac{a}{b}', numbered: false } });
    expect(JSON.stringify(doc)).not.toMatch(/[\ue000\ue001]/);
  });

  it('keeps MathType OLE previews as images and flags them for review', async () => {
    const obj =
      '<w:object><v:shape id="_x0000_i1025" type="#_x0000_t75"><v:imagedata r:id="rIdImg" o:title=""/></v:shape>' +
      '<o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="_x0000_i1025" DrawAspect="Content" ObjectID="_1"/></w:object>';
    const body = `<w:p>${run('解方程式 ')}<w:r>${obj}</w:r>${run(' 得 x=2')}</w:p>`;
    const { doc, report } = await importWordFileWithReport(await buildDocx(body), 'mt.docx');

    expect(report.mathTypeObjects).toBe(1);
    const types = doc.content.map((n) => n.type);
    expect(types).toContain('image');
    const text = JSON.stringify(doc);
    expect(text).toContain(MATHTYPE_FLAG_TEXT);
    expect(text).toContain('"type":"highlight"');
    expect(text).toContain('data:image/png;base64');
  });

  it('converts MathType OLE objects into math nodes when their MTEF data decodes', async () => {
    const ole = new Uint8Array(readFileSync(new URL('../test-fixtures/mathtype/equation2.bin', import.meta.url)));
    const obj =
      '<w:object><v:shape id="_x0000_i1025" type="#_x0000_t75"><v:imagedata r:id="rIdImg" o:title=""/></v:shape>' +
      '<o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="_x0000_i1025" DrawAspect="Content" ObjectID="_1" r:id="rIdOle1"/></w:object>';
    const body = `<w:p>${run('公式 ')}<w:r>${obj}</w:r>${run(' 為解')}</w:p>`;
    const { doc, report } = await importWordFileWithReport(await buildDocx(body, { rIdOle1: ole }), 'mt.docx');

    expect(report).toEqual({ ommlEquations: 0, mathTypeObjects: 0, mathTypeConverted: 1 });
    expect(doc.content).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '公式 ' },
          { type: 'mathInline', attrs: { latex: '\\dfrac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}' } },
          { type: 'text', text: ' 為解' },
        ],
      },
    ]);
  });

  it('imports documents without equations unchanged', async () => {
    const { doc, report } = await importWordFileWithReport(await buildDocx(`<w:p>${run('純文字段落')}</w:p>`), 'plain.docx');
    expect(report).toEqual({ ommlEquations: 0, mathTypeObjects: 0, mathTypeConverted: 0 });
    expect(doc.content).toEqual([{ type: 'paragraph', content: [{ type: 'text', text: '純文字段落' }] }]);
  });

  it('does not leak <p> tags from table cells and keeps superscripts distinct from strike-through', () => {
    const blocks = htmlToTipTapContent(
      '<table><tr><th><p>題號</p></th><th><p>答案</p></th></tr><tr><td><p>1</p><p>第二段</p></td><td><p>x<sup>2</sup> <s>錯</s></p></td></tr></table>',
    );
    const json = JSON.stringify(blocks);
    expect(json).not.toContain('p>');
    expect(json).toContain('"text":"題號"');
    expect(json).toContain('"text":" 第二段"');
    expect(json).toContain('{"type":"text","text":"2","marks":[{"type":"superscript"}]}');
    expect(json).toContain('{"type":"text","text":"錯","marks":[{"type":"strike"}]}');
  });
});
