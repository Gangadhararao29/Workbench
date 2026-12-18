import { Inject, Injectable, InjectionToken, Optional, computed, signal } from '@angular/core';
import Dexie, { type Table } from 'dexie';

// ---------------------------------------------------------------------------
// Schema & Database Abstraction
// ---------------------------------------------------------------------------

export interface KeyValueEntry {
  key: string;
  value: string; // JSON-serialised
}

export interface WorkspaceDbTable {
  get(key: string): Promise<KeyValueEntry | undefined>;
  put(item: KeyValueEntry): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  toArray(): Promise<KeyValueEntry[]>;
  clear(): Promise<void>;
  bulkPut(items: KeyValueEntry[]): Promise<unknown>;
}

export interface WorkspaceDbClient {
  settings: WorkspaceDbTable;
  workspaces: WorkspaceDbTable;
  transaction<T>(
    mode: 'r' | 'rw',
    tables: readonly unknown[],
    scope: () => Promise<T>,
  ): Promise<T>;
}

class WorkbenchDb extends Dexie implements WorkspaceDbClient {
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

const sharedDb = new WorkbenchDb();
sharedDb.on('blocked', () => {
  console.warn('[WorkspaceStorage] IndexedDB upgrade blocked by another open Workbench tab.');
});

export const WORKBENCH_DB = new InjectionToken<WorkspaceDbClient>('WORKBENCH_DB');

// ---------------------------------------------------------------------------
// Types & Helpers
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

interface ErrorLike {
  name?: string;
  message?: string;
  inner?: ErrorLike;
  failures?: unknown[];
}

export function hasStorageErrorName(error: unknown, targetName: string): boolean {
  const err = error as ErrorLike | null;
  if (!err || typeof err !== 'object') return false;
  if (err.name === targetName) return true;
  if (err.inner && hasStorageErrorName(err.inner, targetName)) return true;
  if (Array.isArray(err.failures)) {
    return err.failures.some((failure) => hasStorageErrorName(failure, targetName));
  }
  return false;
}

export function isQuotaExceededError(error: unknown): boolean {
  return hasStorageErrorName(error, 'QuotaExceededError');
}

export function isMissingIndexedDbError(error: unknown): boolean {
  if (hasStorageErrorName(error, 'MissingAPIError')) {
    return true;
  }
  const err = error as ErrorLike | null;
  if (
    typeof indexedDB === 'undefined' &&
    err?.name === 'DatabaseClosedError' &&
    typeof err.message === 'string' &&
    err.message.includes('MissingAPIError')
  ) {
    return true;
  }
  return false;
}

function verifyTableRows(
  actualRows: KeyValueEntry[],
  expectedRows: KeyValueEntry[],
  table: StorageTable,
): void {
  const actualMap = new Map<string, string>();
  for (const entry of actualRows) {
    if (!entry || typeof entry.key !== 'string' || FORBIDDEN_KEYS.has(entry.key)) continue;
    actualMap.set(entry.key, entry.value);
  }

  const expectedMap = new Map<string, string>();
  for (const row of expectedRows) {
    expectedMap.set(row.key, row.value);
  }

  if (actualMap.size !== expectedMap.size) {
    throw new Error(
      `Restored workspace verification failed for "${table}": expected ${expectedMap.size} entries, found ${actualMap.size}.`,
    );
  }

  for (const [key, expectedValue] of expectedMap.entries()) {
    if (!actualMap.has(key)) {
      throw new Error(
        `Restored workspace verification failed for "${table}": missing key "${key}".`,
      );
    }
    const actualValue = actualMap.get(key);
    if (actualValue !== expectedValue) {
      throw new Error(
        `Restored workspace verification failed for "${table}": value mismatch for key "${key}".`,
      );
    }
  }
}

/**
 * IndexedDB-backed persistence layer.
 *
 * Legacy localStorage state is intentionally ignored. This app starts fresh on
 * deployment and keeps IndexedDB as the only persistent source.
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceStorage {
  private readonly db: WorkspaceDbClient;
  private memoryStore = new Map<string, string>();
  private fallbackTables: Record<StorageTable, Map<string, string>> = {
    settings: new Map(),
    workspaces: new Map(),
  };
  private failedWriteKeys: Record<StorageTable, Set<string>> = {
    settings: new Set(),
    workspaces: new Set(),
  };
  private failedDeleteKeys: Record<StorageTable, Set<string>> = {
    settings: new Set(),
    workspaces: new Set(),
  };
  private pendingWrites = new Set<Promise<void>>();
  private pendingWriteCount = signal(0);

  readonly hasPendingWrites = computed(() => this.pendingWriteCount() > 0);
  readonly storageWarning = signal<string | null>(null);

  constructor(@Optional() @Inject(WORKBENCH_DB) dbInstance?: WorkspaceDbClient) {
    this.db = dbInstance ?? sharedDb;
  }

  private hasFailedPersistence(): boolean {
    return (
      this.failedWriteKeys.settings.size > 0 ||
      this.failedWriteKeys.workspaces.size > 0 ||
      this.failedDeleteKeys.settings.size > 0 ||
      this.failedDeleteKeys.workspaces.size > 0
    );
  }

  private clearKeyFailure(table: StorageTable, key: string): void {
    this.failedWriteKeys[table].delete(key);
    this.failedDeleteKeys[table].delete(key);
    if (!this.hasFailedPersistence() && this.storageWarning()) {
      this.storageWarning.set(null);
    }
  }

  private recordStorageError(context: string, error: unknown): void {
    if (isMissingIndexedDbError(error)) return;
    const err = error as ErrorLike | null;
    if (isQuotaExceededError(error)) {
      this.storageWarning.set(
        'Browser storage quota exceeded; recent edits remain in memory for this session.',
      );
    } else if (hasStorageErrorName(error, 'VersionError')) {
      this.storageWarning.set(
        'IndexedDB schema version conflict detected; using in-memory session storage.',
      );
    } else {
      const detail = err?.inner?.message || err?.message || err?.inner?.name || err?.name || 'Unknown error';
      this.storageWarning.set(`Workspace persistence warning (${context}): ${detail}`);
    }
  }

  private trackWrite(promise: Promise<void>): Promise<void> {
    this.pendingWrites.add(promise);
    this.pendingWriteCount.set(this.pendingWrites.size);
    return promise.finally(() => {
      this.pendingWrites.delete(promise);
      this.pendingWriteCount.set(this.pendingWrites.size);
    });
  }

  async flushAsync(): Promise<void> {
    while (this.pendingWrites.size > 0) {
      await Promise.allSettled([...this.pendingWrites]);
    }
  }

  async getAsync<T>(key: string, fallback: T, table: StorageTable = 'settings'): Promise<T> {
    if (this.failedDeleteKeys[table].has(key)) {
      return fallback;
    }
    if (this.failedWriteKeys[table].has(key)) {
      const pendingValue = this.fallbackTables[table].get(key);
      if (pendingValue !== undefined) {
        try {
          return JSON.parse(pendingValue) as T;
        } catch {
          return fallback;
        }
      }
    }

    try {
      const entry = await this.db[table].get(key);
      if (entry) {
        this.memoryStore.set(key, entry.value);
        this.fallbackTables[table].set(key, entry.value);
        return JSON.parse(entry.value) as T;
      }
      return fallback;
    } catch (error) {
      if (!isMissingIndexedDbError(error)) {
        this.recordStorageError('read', error);
        throw error;
      }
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
    if (serialized === undefined) {
      await this.deleteAsync(key, table);
      return;
    }

    this.memoryStore.set(key, serialized);
    this.fallbackTables[table].set(key, serialized);

    const writePromise = (async () => {
      try {
        await this.db[table].put({ key, value: serialized });
        this.clearKeyFailure(table, key);
      } catch (error) {
        if (!isMissingIndexedDbError(error)) {
          this.failedWriteKeys[table].add(key);
          this.failedDeleteKeys[table].delete(key);
          this.recordStorageError('write', error);
          throw error;
        }
      }
    })();

    await this.trackWrite(writePromise);
  }

  async deleteAsync(key: string, table: StorageTable = 'settings'): Promise<void> {
    await this.performDeleteAsync(key, table, false);
  }

  private async performDeleteAsync(
    key: string,
    table: StorageTable,
    keepInMemoryOnFailure: boolean,
  ): Promise<void> {
    const prevMem = this.memoryStore.get(key);
    const prevFallback = this.fallbackTables[table].get(key);
    this.memoryStore.delete(key);
    this.fallbackTables[table].delete(key);

    const deletePromise = (async () => {
      try {
        await this.db[table].delete(key);
        this.clearKeyFailure(table, key);
      } catch (error) {
        if (!isMissingIndexedDbError(error)) {
          if (keepInMemoryOnFailure) {
            this.failedDeleteKeys[table].add(key);
            this.failedWriteKeys[table].delete(key);
          } else {
            if (prevMem !== undefined) this.memoryStore.set(key, prevMem);
            if (prevFallback !== undefined) this.fallbackTables[table].set(key, prevFallback);
          }
          this.recordStorageError('delete', error);
          throw error;
        }
      }
    })();

    await this.trackWrite(deletePromise);
  }

  async getAllAsync<T>(table: StorageTable = 'settings'): Promise<Record<string, T>> {
    try {
      const entries = await this.db[table].toArray();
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
    } catch (error) {
      if (!isMissingIndexedDbError(error)) {
        this.recordStorageError('read', error);
        throw error;
      }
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

  private overlayUnpersistedEdits(
    record: Record<string, unknown>,
    table: StorageTable,
  ): Record<string, unknown> {
    if (this.failedWriteKeys[table].size === 0 && this.failedDeleteKeys[table].size === 0) {
      return record;
    }
    const merged: Record<string, unknown> = { ...record };
    for (const deletedKey of this.failedDeleteKeys[table]) {
      delete merged[deletedKey];
    }
    for (const failedKey of this.failedWriteKeys[table]) {
      if (FORBIDDEN_KEYS.has(failedKey)) continue;
      const raw = this.fallbackTables[table].get(failedKey);
      if (raw !== undefined) {
        try {
          merged[failedKey] = JSON.parse(raw);
        } catch {
          // Skip malformed fallback entries.
        }
      }
    }
    return merged;
  }

  async exportAllAsync(): Promise<IndexedDbSnapshot> {
    await this.flushAsync();
    const [settings, workspaces] = await Promise.all([
      this.getAllAsync<unknown>('settings'),
      this.getAllAsync<unknown>('workspaces'),
    ]);
    return {
      settings: this.overlayUnpersistedEdits(settings, 'settings'),
      workspaces: this.overlayUnpersistedEdits(workspaces, 'workspaces'),
    };
  }

  private async getTableBytesAsync(table: StorageTable): Promise<number> {
    try {
      const entries = await this.db[table].toArray();
      let bytes = 0;
      for (const entry of entries) {
        if (FORBIDDEN_KEYS.has(entry.key)) continue;
        bytes += utf8ByteLength(entry.key) + utf8ByteLength(entry.value);
      }
      return bytes;
    } catch (error) {
      if (!isMissingIndexedDbError(error)) {
        this.recordStorageError('read', error);
        throw error;
      }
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

    const buildRows = (
      record: Record<string, unknown>,
    ): { rows: KeyValueEntry[]; map: Map<string, string> } => {
      const rows: KeyValueEntry[] = [];
      const map = new Map<string, string>();
      for (const [key, value] of Object.entries(record)) {
        if (FORBIDDEN_KEYS.has(key)) continue;
        const serialized = JSON.stringify(value);
        if (serialized === undefined) continue;
        map.set(key, serialized);
        rows.push({ key, value: serialized });
      }
      return { rows, map };
    };

    const settingsPrepared = buildRows(snapshot.settings);
    const workspacesPrepared = buildRows(snapshot.workspaces);

    let usedFallback = false;
    try {
      await this.db.transaction('rw', [this.db.settings, this.db.workspaces], async () => {
        await this.db.settings.clear();
        await this.db.workspaces.clear();
        if (settingsPrepared.rows.length > 0) {
          await this.db.settings.bulkPut(settingsPrepared.rows);
        }
        if (workspacesPrepared.rows.length > 0) {
          await this.db.workspaces.bulkPut(workspacesPrepared.rows);
        }
      });
    } catch (error) {
      if (isMissingIndexedDbError(error)) {
        usedFallback = true;
      } else {
        this.recordStorageError('restore', error);
        throw error;
      }
    }

    if (!usedFallback) {
      try {
        const [persistedSettings, persistedWorkspaces] = await Promise.all([
          this.db.settings.toArray(),
          this.db.workspaces.toArray(),
        ]);
        verifyTableRows(persistedSettings, settingsPrepared.rows, 'settings');
        verifyTableRows(persistedWorkspaces, workspacesPrepared.rows, 'workspaces');
      } catch (error) {
        if (isMissingIndexedDbError(error)) {
          usedFallback = true;
        } else {
          this.recordStorageError('verify', error);
          throw error;
        }
      }
    }

    this.memoryStore.clear();
    this.fallbackTables.settings = settingsPrepared.map;
    this.fallbackTables.workspaces = workspacesPrepared.map;
    for (const [key, value] of settingsPrepared.map.entries()) {
      this.memoryStore.set(key, value);
    }
    for (const [key, value] of workspacesPrepared.map.entries()) {
      this.memoryStore.set(key, value);
    }
    this.failedWriteKeys.settings.clear();
    this.failedWriteKeys.workspaces.clear();
    this.failedDeleteKeys.settings.clear();
    this.failedDeleteKeys.workspaces.clear();
    if (this.storageWarning()) {
      this.storageWarning.set(null);
    }
  }

  async clearTableAsync(table: StorageTable): Promise<void> {
    await this.flushAsync();
    try {
      await this.db[table].clear();
    } catch (error) {
      if (!isMissingIndexedDbError(error)) {
        this.recordStorageError('clear', error);
        throw error;
      }
    }

    this.fallbackTables[table].clear();
    this.failedWriteKeys[table].clear();
    this.failedDeleteKeys[table].clear();
    this.memoryStore.clear();
    const otherTable: StorageTable = table === 'settings' ? 'workspaces' : 'settings';
    for (const [key, value] of this.fallbackTables[otherTable].entries()) {
      this.memoryStore.set(key, value);
    }
    if (!this.hasFailedPersistence() && this.storageWarning()) {
      this.storageWarning.set(null);
    }
  }

  async clearAllAsync(): Promise<void> {
    await this.flushAsync();
    try {
      await this.db.transaction('rw', [this.db.settings, this.db.workspaces], async () => {
        await this.db.settings.clear();
        await this.db.workspaces.clear();
      });
    } catch (error) {
      if (!isMissingIndexedDbError(error)) {
        this.recordStorageError('clear', error);
        throw error;
      }
    }

    this.memoryStore.clear();
    this.fallbackTables.settings.clear();
    this.fallbackTables.workspaces.clear();
    this.failedWriteKeys.settings.clear();
    this.failedWriteKeys.workspaces.clear();
    this.failedDeleteKeys.settings.clear();
    this.failedDeleteKeys.workspaces.clear();
    if (this.storageWarning()) {
      this.storageWarning.set(null);
    }
  }

  get<T>(key: string, fallback: T): T {
    const mem = this.memoryStore.get(key);
    return mem === undefined ? fallback : (JSON.parse(mem) as T);
  }

  set<T>(key: string, value: T, table: StorageTable = 'settings'): void {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) {
      this.remove(key, table);
      return;
    }
    this.memoryStore.set(key, serialized);
    this.fallbackTables[table].set(key, serialized);
    void this.setAsync(key, value, table).catch(() => void 0);
  }

  remove(key: string, table: StorageTable = 'settings'): void {
    void this.performDeleteAsync(key, table, true).catch(() => void 0);
  }
}
