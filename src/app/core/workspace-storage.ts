import { Injectable, signal } from '@angular/core';
import Dexie, { type Table } from 'dexie';

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

interface KeyValueEntry {
  key: string;
  value: string; // JSON-serialised
}

class WorkbenchDb extends Dexie {
  settings!: Table<KeyValueEntry, string>;
  workspaces!: Table<KeyValueEntry, string>;

  constructor() {
    super('workbench');
    this.version(1).stores({
      settings: 'key',
      workspaces: 'key',
    });
  }
}

const db = new WorkbenchDb();
db.on('blocked', () => {
  console.warn('[WorkspaceStorage] IndexedDB upgrade blocked by another open Workbench tab.');
});

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export type StorageTable = 'settings' | 'workspaces';

export interface IndexedDbSnapshot {
  settings: Record<string, unknown>;
  workspaces: Record<string, unknown>;
}

export interface IndexedDbUsage {
  settingsBytes: number;
  workspacesBytes: number;
  totalBytes: number;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(value: string): number {
  if (!value) return 0;
  return textEncoder ? textEncoder.encode(value).byteLength : value.length * 2;
}

/**
 * IndexedDB-backed persistence layer.
 *
 * Legacy localStorage state is intentionally ignored. This app starts fresh on
 * deployment and keeps IndexedDB as the only persistent source.
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceStorage {
  private memoryStore = new Map<string, string>();
  private fallbackTables: Record<StorageTable, Map<string, string>> = {
    settings: new Map(),
    workspaces: new Map(),
  };
  private pendingWrites = new Set<Promise<void>>();
  readonly storageWarning = signal<string | null>(null);

  private recordStorageError(context: string, error: unknown): void {
    const err = error as { name?: string; message?: string } | null;
    const name = err?.name || '';
    if (name === 'QuotaExceededError') {
      this.storageWarning.set('Browser storage quota exceeded; recent edits remain in memory for this session.');
    } else if (name === 'VersionError') {
      this.storageWarning.set('IndexedDB schema version conflict detected; using in-memory session storage.');
    } else if (name && name !== 'MissingAPIError') {
      this.storageWarning.set(`Workspace persistence warning (${context}): ${err?.message || name}`);
    }
  }

  private trackWrite(promise: Promise<void>): Promise<void> {
    this.pendingWrites.add(promise);
    return promise.finally(() => {
      this.pendingWrites.delete(promise);
    });
  }

  async flushAsync(): Promise<void> {
    if (this.pendingWrites.size === 0) return;
    await Promise.allSettled([...this.pendingWrites]);
  }

  async getAsync<T>(key: string, fallback: T, table: StorageTable = 'settings'): Promise<T> {
    try {
      const entry = await db[table].get(key);
      if (entry) {
        this.memoryStore.set(key, entry.value);
        this.fallbackTables[table].set(key, entry.value);
        return JSON.parse(entry.value) as T;
      }
      const fb = this.fallbackTables[table].get(key);
      return fb !== undefined ? (JSON.parse(fb) as T) : fallback;
    } catch {
      const fb = this.fallbackTables[table].get(key);
      if (fb !== undefined) {
        try {
          return JSON.parse(fb) as T;
        } catch {
          return fallback;
        }
      }
      return fallback;
    }
  }

  async setAsync<T>(key: string, value: T, table: StorageTable = 'settings'): Promise<void> {
    const serialized = JSON.stringify(value);
    this.memoryStore.set(key, serialized);
    this.fallbackTables[table].set(key, serialized);
    const writePromise = (async () => {
      try {
        await db[table].put({ key, value: serialized });
        if (this.storageWarning()) this.storageWarning.set(null);
      } catch (error) {
        this.recordStorageError('write', error);
      }
    })();
    await this.trackWrite(writePromise);
  }

  async deleteAsync(key: string, table: StorageTable = 'settings'): Promise<void> {
    this.memoryStore.delete(key);
    this.fallbackTables[table].delete(key);
    const deletePromise = (async () => {
      try {
        await db[table].delete(key);
      } catch (error) {
        this.recordStorageError('delete', error);
      }
    })();
    await this.trackWrite(deletePromise);
  }

  async getAllAsync<T>(table: StorageTable = 'settings'): Promise<Record<string, T>> {
    try {
      const entries = await db[table].toArray();
      const result: Record<string, T> = {};
      for (const entry of entries) {
        if (FORBIDDEN_KEYS.has(entry.key)) continue;
        try {
          result[entry.key] = JSON.parse(entry.value) as T;
        } catch {
          // Skip malformed entries rather than failing the whole read.
        }
      }
      return result;
    } catch {
      const result: Record<string, T> = {};
      for (const [key, raw] of this.fallbackTables[table].entries()) {
        if (FORBIDDEN_KEYS.has(key)) continue;
        try {
          result[key] = JSON.parse(raw) as T;
        } catch {
          // Skip malformed entries.
        }
      }
      return result;
    }
  }

  async exportAllAsync(): Promise<IndexedDbSnapshot> {
    await this.flushAsync();
    const [settings, workspaces] = await Promise.all([
      this.getAllAsync<unknown>('settings'),
      this.getAllAsync<unknown>('workspaces'),
    ]);
    return { settings, workspaces };
  }

  private async getTableBytesAsync(table: StorageTable): Promise<number> {
    try {
      const entries = await db[table].toArray();
      let bytes = 0;
      for (const entry of entries) {
        if (FORBIDDEN_KEYS.has(entry.key)) continue;
        bytes += utf8ByteLength(entry.key) + utf8ByteLength(entry.value);
      }
      return bytes;
    } catch {
      let bytes = 0;
      for (const [key, raw] of this.fallbackTables[table].entries()) {
        if (FORBIDDEN_KEYS.has(key)) continue;
        bytes += utf8ByteLength(key) + utf8ByteLength(raw);
      }
      return bytes;
    }
  }

  /**
   * Returns the UTF-8 byte size of stored entries in IndexedDB (or fallback memory tables).
   */
  async getUsageBytesAsync(): Promise<IndexedDbUsage> {
    await this.flushAsync();
    const [settingsBytes, workspacesBytes] = await Promise.all([
      this.getTableBytesAsync('settings'),
      this.getTableBytesAsync('workspaces'),
    ]);
    return {
      settingsBytes,
      workspacesBytes,
      totalBytes: settingsBytes + workspacesBytes,
    };
  }

  async replaceAllAsync(snapshot: IndexedDbSnapshot): Promise<void> {
    await this.flushAsync();
    this.memoryStore.clear();

    const toRows = (record: Record<string, unknown>, table: StorageTable): KeyValueEntry[] => {
      this.fallbackTables[table].clear();
      const rows: KeyValueEntry[] = [];
      for (const [key, value] of Object.entries(record)) {
        if (FORBIDDEN_KEYS.has(key)) continue;
        const serialized = JSON.stringify(value);
        this.memoryStore.set(key, serialized);
        this.fallbackTables[table].set(key, serialized);
        rows.push({ key, value: serialized });
      }
      return rows;
    };

    const settingsRows = toRows(snapshot.settings, 'settings');
    const workspaceRows = toRows(snapshot.workspaces, 'workspaces');

    try {
      await db.transaction('rw', db.settings, db.workspaces, async () => {
        await db.settings.clear();
        await db.workspaces.clear();
        if (settingsRows.length > 0) await db.settings.bulkPut(settingsRows);
        if (workspaceRows.length > 0) await db.workspaces.bulkPut(workspaceRows);
      });
    } catch {
      // Fallback maps already updated when IndexedDB is unavailable.
    }
  }

  async clearTableAsync(table: StorageTable): Promise<void> {
    await this.flushAsync();
    for (const key of this.fallbackTables[table].keys()) {
      this.memoryStore.delete(key);
    }
    this.fallbackTables[table].clear();
    try {
      await db[table].clear();
    } catch {
      // Fallback map already cleared.
    }
  }

  async clearAllAsync(): Promise<void> {
    await this.flushAsync();
    this.memoryStore.clear();
    this.fallbackTables.settings.clear();
    this.fallbackTables.workspaces.clear();
    try {
      await db.transaction('rw', db.settings, db.workspaces, async () => {
        await db.settings.clear();
        await db.workspaces.clear();
      });
    } catch {
      // Fallback maps already cleared.
    }
  }

  get<T>(key: string, fallback: T): T {
    const mem = this.memoryStore.get(key);
    return mem === undefined ? fallback : (JSON.parse(mem) as T);
  }

  set<T>(key: string, value: T, table: StorageTable = 'settings'): void {
    const serialized = JSON.stringify(value);
    this.memoryStore.set(key, serialized);
    this.fallbackTables[table].set(key, serialized);
    void this.trackWrite(this.setAsync(key, value, table).catch(() => void 0));
  }

  remove(key: string, table: StorageTable = 'settings'): void {
    this.memoryStore.delete(key);
    this.fallbackTables[table].delete(key);
    void this.trackWrite(this.deleteAsync(key, table).catch(() => void 0));
  }
}
