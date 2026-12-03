import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { IndexedDbStorageAdapter } from '../index.js';

describe('IndexedDbStorageAdapter', () => {
  it('creates, lists, updates, exports/imports .lectern zip, and deletes projects', async () => {
    const adapter = new IndexedDbStorageAdapter(`test-db-${Date.now()}`);

    const created = await adapter.createProject({
      name: '國二理化複習',
      subject: 'science',
      layout: 'exam-a4',
    });

    expect(created.name).toBe('國二理化複習');
    expect(created.subject).toBe('science');
    expect(created.enabledPacks).toEqual(['science', 'math']);

    const list = await adapter.listProjects();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(created.id);

    const chapter = await adapter.loadChapter(created.id, 'ch-1');
    expect(chapter).not.toBeNull();
    expect(chapter?.title).toBe('第 1 章');

    const board = await adapter.loadBoard(created.id, 'board-1');
    expect(board).not.toBeNull();
    expect(board?.pages).toHaveLength(1);

    await adapter.saveAsset(created.id, 'note.txt', new Uint8Array([1, 2, 3]));
    const loadedAsset = await adapter.loadAsset(created.id, 'note.txt');
    expect(loadedAsset).toEqual(new Uint8Array([1, 2, 3]));

    const zipBytes = await adapter.exportZip(created.id);
    expect(zipBytes.byteLength).toBeGreaterThan(0);

    const imported = await adapter.importZip(zipBytes);
    expect(imported.id).not.toBe(created.id);
    expect(imported.name).toBe('國二理化複習');

    const listAfterImport = await adapter.listProjects();
    expect(listAfterImport).toHaveLength(2);

    await adapter.deleteProject(created.id);
    const listAfterDelete = await adapter.listProjects();
    expect(listAfterDelete).toHaveLength(1);
  });
});
