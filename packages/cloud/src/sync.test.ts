import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { ASSET_REF_PREFIX, decodeDataUrl, encodeDataUrl } from './assets.js';
import { MemoryBackend } from './memoryBackend.js';
import { CONSENT_VERSION, NotRegisteredError, PageoutSync, memoryRevStore } from './sync.js';

const bigPng = encodeDataUrl('image/png', new Uint8Array(2000).map((_, i) => i % 251));
const smallSvg = 'data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E';

async function makeZip(opts: { title?: string; withImage?: boolean; chapters?: string[] } = {}) {
  const zip = new JSZip();
  zip.file(
    'project.json',
    JSON.stringify({ id: 'proj-local-1', name: opts.title ?? '七上數學', subject: 'math', recordings: [{ id: 'r1' }] }),
  );
  for (const id of opts.chapters ?? ['ch-1']) {
    zip.file(
      `chapters/${id}.json`,
      JSON.stringify({
        id,
        title: `章節 ${id}`,
        type: 'doc',
        content: [
          { type: 'examHeader', attrs: {} },
          { type: 'image', attrs: { src: opts.withImage ? bigPng : smallSvg } },
          { type: 'figure', attrs: { src: opts.withImage ? bigPng : smallSvg } },
        ],
      }),
    );
  }
  zip.file('boards/b-1.json', JSON.stringify({ id: 'b-1', title: '白板', pages: [] }));
  return zip.generateAsync({ type: 'uint8array' });
}

function setup() {
  const backend = new MemoryBackend();
  backend.user = { id: 'uid-a', email: 'a@example.com', name: '甲老師' };
  return { backend, sync: new PageoutSync(backend, memoryRevStore()) };
}

describe('PageoutSync', () => {
  it('requires registration with consent before upload', async () => {
    const { sync } = setup();
    await expect(sync.uploadProject(await makeZip())).rejects.toBeInstanceOf(NotRegisteredError);
    const teacher = await sync.register({ school: '測試國中' });
    expect(teacher.consent_ver).toBe(CONSENT_VERSION);
    expect(teacher.display_name).toBe('甲老師');
    expect(teacher.record_exams).toBe(true);
  });

  it('uploads project, chapters and boards; images go to storage once', async () => {
    const { backend, sync } = setup();
    await sync.register({});
    const result = await sync.uploadProject(await makeZip({ withImage: true }));
    expect(result).toMatchObject({ status: 'uploaded', created: true, images: 1, rev: 1 });
    const [chapter] = [...backend.children.chapter.values()];
    expect(chapter.kind).toBe('exam');
    const json = JSON.stringify(chapter.content);
    expect(json).not.toContain('data:image/png');
    expect(json).toContain(ASSET_REF_PREFIX);
    expect(backend.files.size).toBe(1);
    expect(backend.assets.size).toBe(1);
    expect([...backend.children.board.values()]).toHaveLength(1);
    // 錄音不上傳
    expect([...backend.projects.values()][0].meta.recordings).toEqual([]);
  });

  it('keeps small inline images inline', async () => {
    const { backend, sync } = setup();
    await sync.register({});
    await sync.uploadProject(await makeZip());
    expect(backend.files.size).toBe(0);
    expect(JSON.stringify([...backend.children.chapter.values()][0].content)).toContain(smallSvg);
  });

  it('round-trips through download with images restored', async () => {
    const { sync } = setup();
    await sync.register({});
    const up = await sync.uploadProject(await makeZip({ withImage: true }));
    if (up.status !== 'uploaded') throw new Error('upload failed');
    const down = await sync.downloadProject(up.cloudId);
    expect(down.localId).toBe('proj-local-1');
    const zip = await JSZip.loadAsync(down.zip);
    const chapter = JSON.parse(await zip.file('chapters/ch-1.json')!.async('string'));
    const restored = decodeDataUrl(chapter.content[1].attrs.src)!;
    expect(restored.mime).toBe('image/png');
    expect([...restored.bytes]).toEqual([...decodeDataUrl(bigPng)!.bytes]);
    expect(zip.file('boards/b-1.json')).toBeTruthy();
  });

  it('updates in place and removes chapters deleted locally', async () => {
    const { backend, sync } = setup();
    await sync.register({});
    await sync.uploadProject(await makeZip({ chapters: ['ch-1', 'ch-2'] }));
    const second = await sync.uploadProject(await makeZip({ title: '改名', chapters: ['ch-2'] }));
    expect(second).toMatchObject({ status: 'uploaded', created: false, rev: 2 });
    expect(backend.projects.size).toBe(1);
    expect([...backend.children.chapter.values()].map((c) => c.id)).toEqual(['ch-2']);
    expect((await sync.listProjects())[0]).toMatchObject({ title: '改名', local_id: 'proj-local-1', rev: 2 });
  });

  it('detects a newer cloud version from another device, and force overwrites', async () => {
    const backend = new MemoryBackend();
    backend.user = { id: 'uid-a', email: 'a@example.com' };
    const deviceA = new PageoutSync(backend, memoryRevStore());
    const deviceB = new PageoutSync(backend, memoryRevStore());
    await deviceA.register({});
    const first = await deviceA.uploadProject(await makeZip());
    if (first.status !== 'uploaded') throw new Error('upload failed');
    await deviceB.downloadProject(first.cloudId);
    expect((await deviceB.uploadProject(await makeZip({ title: 'B 改' }))).status).toBe('uploaded');

    const conflict = await deviceA.uploadProject(await makeZip({ title: 'A 改' }));
    expect(conflict).toMatchObject({ status: 'conflict', cloudRev: 2 });
    expect([...backend.projects.values()][0].title).toBe('B 改');

    const forced = await deviceA.uploadProject(await makeZip({ title: 'A 改' }), { force: true });
    expect(forced).toMatchObject({ status: 'uploaded', rev: 3 });
    expect([...backend.projects.values()][0].title).toBe('A 改');
  });

  it('teachers cannot see each other, and delete-all removes everything', async () => {
    const { backend, sync } = setup();
    await sync.register({});
    await sync.uploadProject(await makeZip({ withImage: true }));
    backend.user = { id: 'uid-b', email: 'b@example.com' };
    await sync.register({});
    expect(await sync.listProjects()).toEqual([]);
    backend.user = { id: 'uid-a', email: 'a@example.com' };
    await sync.deleteAllMyData();
    expect(backend.projects.size).toBe(0);
    expect(backend.files.size).toBe(0);
    expect(await sync.teacher()).toBeNull();
  });
});
