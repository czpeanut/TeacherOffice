import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Subject } from '@lectern/model';

export interface BankItem {
  id: string;
  title: string;
  subject: Subject;
  tags: string[];
  nodeJson: Record<string, unknown>;
  createdAt: string;
}

interface BankDB extends DBSchema {
  items: {
    key: string;
    value: BankItem;
  };
}

export class QuestionBankStore {
  private dbPromise: Promise<IDBPDatabase<BankDB>> | null = null;
  private readonly dbName: string;

  constructor(dbName = 'lectern-question-bank') {
    this.dbName = dbName;
  }

  private getDb() {
    if (!this.dbPromise) {
      this.dbPromise = openDB<BankDB>(this.dbName, 1, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('items')) {
            db.createObjectStore('items', { keyPath: 'id' });
          }
        },
      });
    }
    return this.dbPromise;
  }

  async addItem(input: Omit<BankItem, 'id' | 'createdAt'>): Promise<BankItem> {
    const item: BankItem = {
      ...input,
      id: `bank-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    const db = await this.getDb();
    await db.put('items', item);
    return item;
  }

  async listItems(query = ''): Promise<BankItem[]> {
    const db = await this.getDb();
    const all = await db.getAll('items');
    const q = query.trim().toLowerCase();
    const filtered = q
      ? all.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            item.tags.some((t) => t.toLowerCase().includes(q)),
        )
      : all;
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async deleteItem(id: string): Promise<void> {
    const db = await this.getDb();
    await db.delete('items', id);
  }
}
