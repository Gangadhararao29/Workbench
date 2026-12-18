import { describe, expect, it } from 'vitest';
import {
  type KeyValueEntry,
  type WorkspaceDbClient,
  type WorkspaceDbTable,
  WorkspaceStorage,
} from './workspace-storage';

interface FakeDbOptions {
  quotaBytes?: number;
  failOnPut?: Error;
  failOnDelete?: Error;
  failOnGet?: Error;
  failOnToArray?: Error;
  failOnClear?: Error;
  failOnTransaction?: Error;
  dropKeyOnBulkPut?: string;
  corruptValueOnBulkPut?: string;
}

function createFakeDb(options: FakeDbOptions = {}) {
  const tables: Record<'settings' | 'workspaces', Map<string, string>> = {
    settings: new Map(),
    workspaces: new Map(),
  };

  const totalBytes = (
    draftSettings: Map<string, string>,
    draftWorkspaces: Map<string, string>,
  ): number => {
    let bytes = 0;
    for (const [k, v] of draftSettings.entries()) bytes += k.length + v.length;
    for (const [k, v] of draftWorkspaces.entries()) bytes += k.length + v.length;
    return bytes;
  };

  const makeTable = (name: 'settings' | 'workspaces'): WorkspaceDbTable => ({
    get: async (key: string) => {
      if (options.failOnGet) throw options.failOnGet;
      const value = tables[name].get(key);
      return value === undefined ? undefined : { key, value };
    },
    put: async (item: KeyValueEntry) => {
      if (options.failOnPut) throw options.failOnPut;
      if (options.quotaBytes !== undefined) {
        const nextMap = new Map(tables[name]);
        nextMap.set(item.key, item.value);
        const otherName = name === 'settings' ? 'workspaces' : 'settings';
        if (totalBytes(name === 'settings' ? nextMap : tables.settings, name === 'workspaces' ? nextMap : tables[otherName]) > options.quotaBytes) {
          throw Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' });
        }
      }
      tables[name].set(item.key, item.value);
    },
    delete: async (key: string) => {
      if (options.failOnDelete) throw options.failOnDelete;
      tables[name].delete(key);
    },
    toArray: async () => {
      if (options.failOnToArray) throw options.failOnToArray;
      return Array.from(tables[name].entries()).map(([key, value]) => ({ key, value }));
    },
    clear: async () => {
      if (options.failOnClear) throw options.failOnClear;
      tables[name].clear();
    },
    bulkPut: async (items: KeyValueEntry[]) => {
      if (options.quotaBytes !== undefined) {
        const nextMap = new Map(tables[name]);
        for (const item of items) {
          nextMap.set(item.key, item.value);
        }
        const projected = totalBytes(
          name === 'settings' ? nextMap : tables.settings,
          name === 'workspaces' ? nextMap : tables.workspaces,
        );
        if (projected > options.quotaBytes) {
          throw Object.assign(new Error('Quota exceeded during bulkPut'), {
            name: 'QuotaExceededError',
          });
        }
      }
      for (const item of items) {
        if (options.dropKeyOnBulkPut === item.key) continue;
        const value =
          options.corruptValueOnBulkPut === item.key ? JSON.stringify({ corrupted: true }) : item.value;
        tables[name].set(item.key, value);
      }
    },
  });

  const db: WorkspaceDbClient = {
    settings: makeTable('settings'),
    workspaces: makeTable('workspaces'),
    transaction: async <T>(_mode: 'r' | 'rw', _tables: readonly unknown[], scope: () => Promise<T>) => {
      if (options.failOnTransaction) {
        throw options.failOnTransaction;
      }
      const settingsBackup = new Map(tables.settings);
      const workspacesBackup = new Map(tables.workspaces);
      try {
        return await scope();
      } catch (error) {
        tables.settings = settingsBackup;
        tables.workspaces = workspacesBackup;
        throw error;
      }
    },
  };

  return { db, tables, options };
}

describe('WorkspaceStorage', () => {
  it('persists, reads, exports, replaces, and clears fallback workspace entries safely', async () => {
    const storage = new WorkspaceStorage();

    await storage.setAsync('workbench.theme', 'dark', 'settings');
    await storage.setAsync('workbench.instances', [{ id: 'tab-1', toolType: 'json-formatter' }], 'workspaces');

    expect(storage.storageWarning()).toBeNull();
    expect(await storage.getAsync('workbench.theme', 'light', 'settings')).toBe('dark');
    expect(storage.get('workbench.theme', 'light')).toBe('dark');

    const snapshot = await storage.exportAllAsync();
    expect(snapshot.settings['workbench.theme']).toBe('dark');
    expect(Array.isArray(snapshot.workspaces['workbench.instances'])).toBe(true);

    await storage.replaceAllAsync({
      settings: { 'workbench.theme': 'light', __proto__: { polluted: true } } as unknown as Record<string, unknown>,
      workspaces: { customKey: { ok: true } },
    });

    expect(await storage.getAsync('workbench.theme', 'dark', 'settings')).toBe('light');
    expect(await storage.getAsync('customKey', null, 'workspaces')).toEqual({ ok: true });
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();

    await storage.clearAllAsync();
    expect(await storage.getAsync('workbench.theme', 'fallback', 'settings')).toBe('fallback');
    expect(await storage.getAsync('customKey', null, 'workspaces')).toBeNull();
  });

  it('tracks concurrent synchronous set calls via flushAsync()', async () => {
    const storage = new WorkspaceStorage();
    storage.set('alpha', 123, 'settings');
    storage.remove('alpha', 'settings');
    await storage.flushAsync();

    expect(await storage.getAsync('alpha', 'missing', 'settings')).toBe('missing');
  });

  it('measures UTF-8 byte usage across settings and workspaces tables', async () => {
    const storage = new WorkspaceStorage();
    await storage.clearAllAsync();

    const emptyUsage = await storage.getUsageBytesAsync();
    expect(emptyUsage).toEqual({
      settingsBytes: 0,
      workspacesBytes: 0,
      totalBytes: 0,
    });

    await storage.setAsync('workbench.favorite-tools', ['json-formatter'], 'settings');
    await storage.setAsync('workbench.instances', [{ id: 'tab-1', toolType: 'json-formatter' }], 'workspaces');

    const usage = await storage.getUsageBytesAsync();
    expect(usage.settingsBytes).toBeGreaterThan(0);
    expect(usage.workspacesBytes).toBeGreaterThan(0);
    expect(usage.totalBytes).toBe(usage.settingsBytes + usage.workspacesBytes);

    await storage.clearAllAsync();
    const afterClear = await storage.getUsageBytesAsync();
    expect(afterClear.totalBytes).toBe(0);
  });

  it('propagates QuotaExceededError on setAsync and preserves in-memory edits for backup export', async () => {
    const fake = createFakeDb({ quotaBytes: 60 });
    const storage = new WorkspaceStorage(fake.db);

    await storage.setAsync('small', 'ok', 'settings');
    await expect(
      storage.setAsync('large-key', 'x'.repeat(200), 'workspaces'),
    ).rejects.toMatchObject({ name: 'QuotaExceededError' });

    expect(storage.storageWarning()).toContain('quota exceeded');
    expect(storage.get('large-key', null)).toBe('x'.repeat(200));

    const exported = await storage.exportAllAsync();
    expect(exported.settings['small']).toBe('ok');
    expect(exported.workspaces['large-key']).toBe('x'.repeat(200));
  });

  it('propagates IndexedDB transaction and quota failures on replaceAllAsync without clobbering existing data', async () => {
    const fake = createFakeDb();
    const storage = new WorkspaceStorage(fake.db);

    await storage.setAsync('workbench.favorite-tools', ['json-formatter'], 'settings');
    await storage.setAsync('workbench.instances', [{ id: 'orig-1' }], 'workspaces');

    fake.options.quotaBytes = 40;
    await expect(
      storage.replaceAllAsync({
        settings: { 'workbench.favorite-tools': ['sql-formatter'] },
        workspaces: { 'workbench.instances': [{ id: 'new-1', payload: 'x'.repeat(150) }] },
      }),
    ).rejects.toMatchObject({ name: 'QuotaExceededError' });

    expect(storage.storageWarning()).toContain('quota exceeded');
    expect(fake.tables.settings.get('workbench.favorite-tools')).toBe(JSON.stringify(['json-formatter']));
    expect(storage.get('workbench.favorite-tools', [])).toEqual(['json-formatter']);
    expect(await storage.getAsync('workbench.instances', [], 'workspaces')).toEqual([{ id: 'orig-1' }]);

    fake.options.quotaBytes = undefined;
    fake.options.failOnTransaction = Object.assign(new Error('Transaction aborted'), {
      name: 'AbortError',
    });

    await expect(
      storage.replaceAllAsync({
        settings: { 'workbench.favorite-tools': ['guid-generator'] },
        workspaces: {},
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(storage.storageWarning()).toContain('Transaction aborted');
    expect(storage.get('workbench.favorite-tools', [])).toEqual(['json-formatter']);
  });

  it('verifies persisted IndexedDB rows after replaceAllAsync and throws on mismatch or dropped keys', async () => {
    const fakeDropped = createFakeDb({ dropKeyOnBulkPut: 'workbench.instances' });
    const storageDropped = new WorkspaceStorage(fakeDropped.db);
    await storageDropped.setAsync('keep', 'yes', 'settings');

    await expect(
      storageDropped.replaceAllAsync({
        settings: { 'workbench.favorite-tools': ['json-formatter'] },
        workspaces: { 'workbench.instances': [{ id: 'tab-1' }] },
      }),
    ).rejects.toThrow('Restored workspace verification failed');

    expect(storageDropped.get('keep', null)).toBe('yes');

    const fakeCorrupt = createFakeDb({ corruptValueOnBulkPut: 'workbench.instances' });
    const storageCorrupt = new WorkspaceStorage(fakeCorrupt.db);

    await expect(
      storageCorrupt.replaceAllAsync({
        settings: {},
        workspaces: { 'workbench.instances': [{ id: 'tab-1' }] },
      }),
    ).rejects.toThrow('Restored workspace verification failed');
  });

  it('propagates deleteAsync, clearTableAsync, clearAllAsync, and getAllAsync failures', async () => {
    const fake = createFakeDb();
    const storage = new WorkspaceStorage(fake.db);
    await storage.setAsync('theme', 'dark', 'settings');

    fake.options.failOnDelete = Object.assign(new Error('Delete tx failed'), {
      name: 'TransactionInactiveError',
    });
    await expect(storage.deleteAsync('theme', 'settings')).rejects.toMatchObject({
      name: 'TransactionInactiveError',
    });

    fake.options.failOnDelete = undefined;
    fake.options.failOnClear = Object.assign(new Error('Clear failed'), { name: 'AbortError' });
    await expect(storage.clearTableAsync('settings')).rejects.toMatchObject({ name: 'AbortError' });

    fake.options.failOnClear = undefined;
    fake.options.failOnTransaction = Object.assign(new Error('ClearAll tx failed'), {
      name: 'AbortError',
    });
    await expect(storage.clearAllAsync()).rejects.toMatchObject({ name: 'AbortError' });
    expect(storage.get('theme', null)).toBe('dark');

    fake.options.failOnTransaction = undefined;
    fake.options.failOnToArray = Object.assign(new Error('Read tx failed'), { name: 'AbortError' });
    await expect(storage.exportAllAsync()).rejects.toMatchObject({ name: 'AbortError' });
  });
});
