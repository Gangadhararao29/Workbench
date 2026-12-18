import { describe, it, expect, beforeEach } from 'vitest';
import { ToolInstanceService } from './tool-instance';
import { WorkspaceStorage } from '../workspace-storage';
import { ToolState } from './tool-state';

describe('ToolInstanceService', () => {
  let service: ToolInstanceService;

  beforeEach(async () => {
    try { window?.localStorage?.clear(); } catch {}
    const storage = new WorkspaceStorage();
    service = new ToolInstanceService(storage);
    await service.ready;
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('ignores legacy saved state and starts fresh when recreating the service', () => {
    const storage = new WorkspaceStorage();
    const savedInstance = {
      id: 'saved-instance',
      toolType: 'json-formatter',
      label: 'JSON Formatter',
      groupId: 'json',
      config: {},
      state: {
        input: { document: '{"saved":true}' },
        output: { document: '' },
        options: { indent: '4 spaces', sortKeys: false },
      },
    };
    storage.set('workbench.instances', [savedInstance]);
    storage.set('workbench.active-instance', savedInstance.id);

    const restoredService = new ToolInstanceService(storage);

    expect(restoredService.instances()).toEqual([]);
    expect(restoredService.activeInstance()).toBeNull();
  });

  it('hydrates instances and selection from IndexedDB when the sync cache is empty', async () => {
    const storage = new WorkspaceStorage();
    const savedInstance = {
      id: 'indexeddb-instance',
      toolType: 'json-formatter',
      label: 'JSON Formatter',
      groupId: 'json',
      config: {},
      state: {
        input: { document: '{"from":"indexeddb"}' },
        output: { document: '' },
        options: { indent: '4 spaces', sortKeys: false },
      },
    };
    vi.spyOn(storage, 'getAsync').mockImplementation(async <T>(key: string, fallback: T): Promise<T> => {
      const value = key === 'workbench.instances'
        ? [savedInstance]
        : key === 'workbench.active-instance'
          ? savedInstance.id
          : fallback;
      return value as T;
    });

    const restoredService = new ToolInstanceService(storage);
    await restoredService.ready;

    expect(restoredService.instances()).toEqual([savedInstance]);
    expect(restoredService.activeInstance()?.id).toBe(savedInstance.id);
  });

  it('discards persisted instances for removed tools during hydration', async () => {
    const storage = new WorkspaceStorage();
    const savedInstances = [
      {
        id: 'current-instance',
        toolType: 'json-formatter',
        label: 'JSON Formatter',
        groupId: 'json',
        config: {},
        state: { input: {}, output: {}, options: {} },
      },
      {
        id: 'removed-instance',
        toolType: 'ef-linq',
        label: 'LINQ & query assistant',
        groupId: 'ef',
        config: {},
        state: { input: {}, output: {}, options: {} },
      },
    ];
    vi.spyOn(storage, 'getAsync').mockImplementation(async <T>(key: string, fallback: T): Promise<T> => {
      const value = key === 'workbench.instances'
        ? savedInstances
        : key === 'workbench.active-instance'
          ? 'removed-instance'
          : fallback;
      return value as T;
    });

    const restoredService = new ToolInstanceService(storage);
    await restoredService.ready;

    expect(restoredService.instances().map((instance) => instance.id)).toEqual(['current-instance']);
    expect(restoredService.activeInstance()).toBeNull();
  });

  it('migrates retired sql-query-builder instances to sql-formatter and normalizes groupId', async () => {
    const storage = new WorkspaceStorage();
    const savedInstances = [
      {
        id: 'legacy-qb',
        toolType: 'sql-query-builder',
        label: 'Query builder',
        groupId: 'sql',
        config: {},
        state: {
          input: {},
          output: { document: 'SELECT id, name FROM users;' },
          options: {},
        },
      },
      {
        id: 'legacy-ef',
        toolType: 'ef-migrations',
        label: 'EF Migrations',
        groupId: 'ef',
        config: {},
        state: { input: {}, output: {}, options: {} },
      },
    ];
    vi.spyOn(storage, 'getAsync').mockImplementation(async <T>(key: string, fallback: T): Promise<T> => {
      const value = key === 'workbench.instances' ? savedInstances : fallback;
      return value as T;
    });

    const restoredService = new ToolInstanceService(storage);
    await restoredService.ready;

    const migratedQb = restoredService.instances().find((i) => i.id === 'legacy-qb');
    expect(migratedQb?.toolType).toBe('sql-formatter');
    expect(migratedQb?.state.input['document']).toBe('SELECT id, name FROM users;');

    const migratedEf = restoredService.instances().find((i) => i.id === 'legacy-ef');
    expect(migratedEf?.groupId).toBe('dotnet');
  });

  it('migrates legacy json-diff instances into unified diff in json mode', async () => {
    const storage = new WorkspaceStorage();
    const savedInstances = [
      {
        id: 'legacy-jdiff',
        toolType: 'json-diff',
        label: 'Diff',
        groupId: 'json',
        config: {},
        state: {
          input: { left: '{"a":1}', right: '{"a":2}' },
          output: {},
          options: { viewMode: 'semantic', renderSideBySide: false },
        },
      },
    ];
    vi.spyOn(storage, 'getAsync').mockImplementation(async <T>(key: string, fallback: T): Promise<T> => {
      return (key === 'workbench.instances' ? savedInstances : fallback) as T;
    });

    const restoredService = new ToolInstanceService(storage);
    await restoredService.ready;

    const migrated = restoredService.instances().find((i) => i.id === 'legacy-jdiff');
    expect(migrated?.toolType).toBe('diff');
    expect(migrated?.groupId).toBe('general');
    expect(migrated?.state.input['jsonLeft']).toBe('{"a":1}');
    expect(migrated?.state.options['mode']).toBe('json');
    expect(migrated?.state.options['jsonViewMode']).toBe('semantic');
  });

  it('migrates legacy csv-to-json instances into json-to-csv in csv-to-json mode', async () => {
    const storage = new WorkspaceStorage();
    const savedInstances = [
      {
        id: 'legacy-csv',
        toolType: 'csv-to-json',
        label: 'CSV → JSON',
        groupId: 'json',
        config: {},
        state: {
          input: { csvInput: 'id;name\n1;Ada' },
          output: {},
          options: { delimiter: ';', hasHeader: true, inferTypes: false, trimFields: true },
        },
      },
    ];
    vi.spyOn(storage, 'getAsync').mockImplementation(async <T>(key: string, fallback: T): Promise<T> => {
      return (key === 'workbench.instances' ? savedInstances : fallback) as T;
    });

    const restoredService = new ToolInstanceService(storage);
    await restoredService.ready;

    const migrated = restoredService.instances().find((i) => i.id === 'legacy-csv');
    expect(migrated?.toolType).toBe('json-to-csv');
    expect(migrated?.groupId).toBe('json');
    expect(migrated?.state.input['document']).toBe('id;name\n1;Ada');
    expect(migrated?.state.options['mode']).toBe('csv-to-json');
    expect(migrated?.state.options['delimiter']).toBe(';');
    expect(migrated?.state.options['inferTypes']).toBe(false);
    expect(migrated?.state.options['trimFields']).toBe(true);
  });

  it('hydrates json-to-sql and sql-to-json instances and merges missing defaults', async () => {
    const storage = new WorkspaceStorage();
    const savedInstances = [
      {
        id: 'saved-j2s',
        toolType: 'json-to-sql',
        label: 'JSON → SQL',
        groupId: 'json',
        config: {},
        state: {
          input: { document: '{"id":9,"name":"Linus"}', tableName: 'Users' },
          output: {},
          options: { dialect: 'postgres' },
        },
      },
      {
        id: 'saved-s2j',
        toolType: 'sql-to-json',
        label: 'SQL → JSON',
        groupId: 'sql',
        config: {},
        state: {
          input: { document: 'Id\tName\n9\tLinus' },
          output: {},
          options: { outputFormat: 'minified' },
        },
      },
    ];
    vi.spyOn(storage, 'getAsync').mockImplementation(async <T>(key: string, fallback: T): Promise<T> => {
      return (key === 'workbench.instances' ? savedInstances : fallback) as T;
    });

    const restoredService = new ToolInstanceService(storage);
    await restoredService.ready;

    const j2s = restoredService.instances().find((i) => i.id === 'saved-j2s');
    const s2j = restoredService.instances().find((i) => i.id === 'saved-s2j');
    expect(j2s?.toolType).toBe('json-to-sql');
    expect(j2s?.groupId).toBe('json');
    expect(s2j?.toolType).toBe('sql-to-json');
    expect(s2j?.groupId).toBe('sql');

    const j2sState = new ToolState(restoredService, 'saved-j2s').state();
    expect(j2sState.options['dialect']).toBe('postgres');
    expect(j2sState.options['activeOutputTab']).toBe('insert');

    const s2jState = new ToolState(restoredService, 'saved-s2j').state();
    expect(s2jState.options['outputFormat']).toBe('minified');
    expect(s2jState.options['firstRowAsHeaders']).toBe(true);
  });

  it('opens and selects a tool instance with default configuration and sidebar state', () => {
    service.open('sql-formatter', 'sql');

    expect(service.instances()).toHaveLength(1);
    expect(service.activeInstance()?.toolType).toBe('sql-formatter');
    expect(service.activeInstance()?.state?.['options']['keywordCase']).toBe('upper');
    expect(service.hasOptions()).toBe(true);
    expect(service.rightDrawerOpened()).toBe(true);
  });

  it('handles tools without options and closes sidebar', () => {
    service.open('guid-generator', 'general');

    expect(service.hasOptions()).toBe(false);
    expect(service.rightDrawerOpened()).toBe(false);
  });

  it('manages searchQuery correctly', () => {
    expect(service.searchQuery()).toBe('');
    service.searchQuery.set('formatter');
    expect(service.searchQuery()).toBe('formatter');
  });

  it('updates options in ToolState without replacing the instance', () => {
    service.open('json-formatter', 'json');
    const id = service.activeInstance()!.id;

    new ToolState(service, id).updateOptions({ sortKeys: true });

    expect(service.activeInstance()?.state?.['options']).toEqual({ indent: '2 spaces', sortKeys: true });
  });

  it('archives and reopens an instance', () => {
    service.open('guid-generator', 'general');
    const id = service.activeInstance()!.id;

    service.close(id);
    expect(service.instances()).toHaveLength(0);
    expect(service.archived()).toHaveLength(1);

    service.reopen(id);
    expect(service.instances()).toHaveLength(1);
    expect(service.activeInstance()?.id).toBe(id);
  });

  it('closes all open instances and clears the active instance', () => {
    service.open('json-formatter', 'json');
    service.open('sql-formatter', 'sql');

    service.closeAll();

    expect(service.instances()).toHaveLength(0);
    expect(service.activeInstance()).toBeNull();
    expect(service.archived()).toHaveLength(2);
  });

  it('open returns the created ToolInstance', () => {
    const created = service.open('json-formatter', 'json');

    expect(created).toBeDefined();
    expect(created.id).toBeTruthy();
    expect(created.toolType).toBe('json-formatter');
    expect(created.groupId).toBe('json');
    expect(created.label).toBe('Tab 1');
  });

  it('names sequential tabs Tab 1, Tab 2, Tab 3 without colliding after close', () => {
    const first = service.open('json-formatter', 'json');
    const second = service.open('json-formatter', 'json');
    expect(first.label).toBe('Tab 1');
    expect(second.label).toBe('Tab 2');

    service.close(first.id);
    const third = service.open('json-formatter', 'json');
    expect(third.label).toBe('Tab 3');
  });

  it('clones an instance with copied options and distinct identity', () => {
    const original = service.open('json-formatter', 'json');
    new ToolState(service, original.id).updateOptions({ indent: '4 spaces', sortKeys: true });

    const cloned = service.clone(original.id);

    expect(cloned).not.toBeNull();
    expect(cloned!.id).not.toBe(original.id);
    expect(cloned!.toolType).toBe('json-formatter');
    expect(cloned!.groupId).toBe('json');
    expect(cloned!.label).toBe('Tab 2');
    expect(cloned!.state?.['options']).toEqual({ indent: '4 spaces', sortKeys: true });

    // Verify mutating cloned options does not affect original
    new ToolState(service, cloned!.id).updateOptions({ indent: 'tab' });
    const updatedOriginal = service.instances().find(i => i.id === original.id);
    const updatedCloned = service.instances().find(i => i.id === cloned!.id);

    expect(updatedOriginal?.state?.['options']['indent']).toBe('4 spaces');
    expect(updatedCloned?.state?.['options']['indent']).toBe('tab');
  });

  it('updates and retrieves instance state', () => {
    const inst = service.open('sql-formatter', 'sql');
    const toolState = new ToolState(service, inst.id);
    toolState.updateInput({ document: 'SELECT * FROM users', cursorPosition: 12 });

    expect(toolState.state().input['document']).toBe('SELECT * FROM users');
    expect(toolState.state().input['cursorPosition']).toBe(12);

    // Partial update merges into state
    toolState.updateInput({ cursorPosition: 20 });
    expect(toolState.state().input['document']).toBe('SELECT * FROM users');
    expect(toolState.state().input['cursorPosition']).toBe(20);
  });

  it('clones an instance with copied state', () => {
    const original = service.open('sql-formatter', 'sql');
    new ToolState(service, original.id).updateInput({ document: 'SELECT 1;' });

    const cloned = service.clone(original.id);
    expect(cloned).not.toBeNull();
    expect(cloned!.state?.['input']['document']).toBe('SELECT 1;');

    // Mutating cloned state does not affect original state
    new ToolState(service, cloned!.id).updateInput({ document: 'SELECT 2;' });
    expect(service.getState(original.id)?.['input']['document']).toBe('SELECT 1;');
    expect(service.getState(cloned!.id)?.['input']['document']).toBe('SELECT 2;');
  });

  it('returns null when cloning a non-existent instance', () => {
    const result = service.clone('non-existent-id');
    expect(result).toBeNull();
  });

  it('reuses existing instance and blocks cloning when supportsMultipleTabs is false', () => {
    const first = service.open('http-request-builder', 'api');
    const second = service.open('http-request-builder', 'api');

    expect(second.id).toBe(first.id);
    expect(service.instances().filter((i) => i.toolType === 'http-request-builder')).toHaveLength(1);
    expect(service.clone(first.id)).toBeNull();
  });

  it('archives previous open single-tab instance when reopening an archived one', () => {
    const archived = service.open('http-request-builder', 'api');
    service.close(archived.id);
    const current = service.open('http-request-builder', 'api');

    const reopened = service.reopen(archived.id);

    expect(reopened?.id).toBe(archived.id);
    expect(service.instances().filter((i) => i.toolType === 'http-request-builder').map((i) => i.id)).toEqual([
      archived.id,
    ]);
    expect(service.archived().some((i) => i.id === current.id)).toBe(true);
  });

  it('deduplicates multiple open single-tab instances during hydration', async () => {
    const storage = new WorkspaceStorage();
    const savedInstances = [
      {
        id: 'http-1',
        toolType: 'http-request-builder',
        label: 'HTTP Client',
        groupId: 'api',
        config: {},
        state: { input: {}, output: {}, options: {} },
      },
      {
        id: 'http-2',
        toolType: 'http-request-builder',
        label: 'HTTP Client 2',
        groupId: 'api',
        config: {},
        state: { input: {}, output: {}, options: {} },
      },
    ];
    vi.spyOn(storage, 'getAsync').mockImplementation(async <T>(key: string, fallback: T): Promise<T> => {
      const value =
        key === 'workbench.instances'
          ? savedInstances
          : key === 'workbench.active-instance'
            ? 'http-2'
            : fallback;
      return value as T;
    });

    const restoredService = new ToolInstanceService(storage);
    await restoredService.ready;

    expect(restoredService.instances().map((i) => i.id)).toEqual(['http-2']);
    expect(restoredService.archived().map((i) => i.id)).toEqual(['http-1']);
    expect(restoredService.activeInstance()?.id).toBe('http-2');
  });

  it('preserves instances opened before IndexedDB hydration completes', async () => {
    const storage = new WorkspaceStorage();
    let releaseHydration!: (value: unknown) => void;
    const savedPromise = new Promise((resolve) => {
      releaseHydration = resolve;
    });
    vi.spyOn(storage, 'getAsync').mockImplementation(async <T>(key: string, fallback: T): Promise<T> => {
      if (key === 'workbench.instances') {
        return (await savedPromise) as T;
      }
      return fallback;
    });

    const raceService = new ToolInstanceService(storage);
    const created = raceService.open('json-formatter', 'json');
    releaseHydration([]);
    await raceService.ready;

    expect(raceService.instances().some((i) => i.id === created.id)).toBe(true);
    expect(raceService.activeInstance()?.id).toBe(created.id);
  });

  it('replaces existing instances instead of merging when rehydrate() is called', async () => {
    const storage = new WorkspaceStorage();
    const svc = new ToolInstanceService(storage);
    await svc.ready;

    const oldTab = svc.open('json-formatter', 'json');
    expect(svc.instances().map((i) => i.id)).toEqual([oldTab.id]);

    const restoredTab = {
      id: 'restored-1',
      toolType: 'sql-formatter',
      label: 'Restored SQL',
      groupId: 'sql',
      config: {},
      state: { input: { document: 'SELECT 1;' }, output: {}, options: {} },
    };
    await storage.replaceAllAsync({
      settings: {},
      workspaces: { 'workbench.instances': [restoredTab] },
    });

    await svc.rehydrate();
    expect(svc.instances().map((i) => i.id)).toEqual(['restored-1']);
    expect(svc.activeInstance()).toBeNull();
  });

  it('flushes pending instances to storage via flushAsync()', async () => {
    const storage = new WorkspaceStorage();
    const svc = new ToolInstanceService(storage);
    await svc.ready;

    const created = svc.open('json-formatter', 'json');
    await svc.flushAsync();

    const snapshot = await storage.exportAllAsync();
    const saved = snapshot.workspaces['workbench.instances'] as Array<{ id: string }>;
    expect(saved.map((i) => i.id)).toEqual([created.id]);
    expect(snapshot.workspaces['workbench.active-instance']).toBe(created.id);
  });

  it('does not wipe IndexedDB when initial hydration fails with a transaction error', async () => {
    const storage = new WorkspaceStorage();
    const removeSpy = vi.spyOn(storage, 'remove');
    vi.spyOn(storage, 'getAsync').mockRejectedValue(
      Object.assign(new Error('IndexedDB read aborted'), { name: 'AbortError' }),
    );

    const failedService = new ToolInstanceService(storage);
    await failedService.ready;

    expect(failedService.instances()).toEqual([]);
    expect(removeSpy).not.toHaveBeenCalled();
  });
});
