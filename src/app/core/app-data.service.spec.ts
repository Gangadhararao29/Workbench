import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppDataService,
  DISMISSED_BANNERS_STORAGE_KEY,
  EXTERNAL_FAVORITES_STORAGE_KEY,
  FAVORITE_TOOLS_KEY,
  LOCAL_FEEDBACK_STORAGE_KEY,
  THEME_STORAGE_KEY,
  THEME_VARS_STORAGE_KEY,
} from './app-data.service';
import { ToolInstanceService } from './tool/tool-instance';
import { WorkspaceStorage } from './workspace-storage';

describe('AppDataService', () => {
  let service: AppDataService;
  let instanceService: ToolInstanceService;
  let storage: WorkspaceStorage;
  let router: { url: string; navigate: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    try {
      window?.localStorage?.clear();
    } catch {}

    router = {
      url: '/',
      navigate: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        WorkspaceStorage,
        ToolInstanceService,
        AppDataService,
        { provide: Router, useValue: router },
      ],
    });

    storage = TestBed.inject(WorkspaceStorage);
    instanceService = TestBed.inject(ToolInstanceService);
    service = TestBed.inject(AppDataService);
    await instanceService.ready;
    await service.ready;
  });

  it('creates an IndexedDB backup with open tabs, closed tabs, and favorite tools', async () => {
    const openTab = instanceService.open('json-formatter', 'json');
    const toClose = instanceService.open('sql-formatter', 'sql');
    instanceService.close(toClose.id);
    service.toggleFavoriteTool('json-formatter');

    // Allow effects to flush storage writes
    TestBed.flushEffects();
    const { backup, stats, filename } = await service.createBackupAsync();

    expect(backup.app).toBe('workbench');
    expect(backup.version).toBe(1);
    expect(filename).toMatch(/^workbench-backup-.*\.json$/);
    expect(stats.openTabs).toBe(1);
    expect(stats.closedTabs).toBe(1);
    expect(stats.favoriteTools).toBe(1);
    expect(backup.data.settings[FAVORITE_TOOLS_KEY]).toEqual(['json-formatter']);
    const savedInstances = backup.data.workspaces['workbench.instances'] as Array<{ id: string }>;
    expect(savedInstances.map((i) => i.id)).toEqual([openTab.id, toClose.id]);
  });

  it('validates backup files and strips prototype pollution keys', () => {
    expect(() => service.parseBackup('')).toThrow('Backup file is empty.');
    expect(() => service.parseBackup('{bad json')).toThrow('Backup file is not valid JSON.');
    expect(() => service.parseBackup(JSON.stringify({ app: 'other', version: 1 }))).toThrow(
      'Unrecognized backup file format.',
    );

    const maliciousJson =
      '{"app":"workbench","version":1,"exportedAt":"2026-12-01T00:00:00.000Z","data":{"settings":{"__proto__":{"polluted":true},"workbench.favorite-tools":["json-formatter","nonexistent-tool"]},"workspaces":{"workbench.instances":[{"id":"t1","toolType":"json-formatter","label":"JSON","groupId":"json","config":{"constructor":{"bad":1}},"state":{"input":{},"output":{},"options":{}}}]}}}';

    const parsed = service.parseBackup(maliciousJson);
    expect(parsed.stats.openTabs).toBe(1);
    expect(parsed.stats.favoriteTools).toBe(1);
    expect(parsed.backup.data.settings[FAVORITE_TOOLS_KEY]).toEqual(['json-formatter']);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed.backup.data.settings, '__proto__')).toBe(false);
  });

  it('supports legacy workspace export format during restore parsing', () => {
    const legacy = JSON.stringify({
      instances: [
        {
          id: 'legacy-1',
          toolType: 'guid-generator',
          label: 'GUID Generator',
          groupId: 'general',
          config: {},
          state: { input: {}, output: {}, options: {} },
        },
      ],
      favorites: ['guid-generator'],
    });

    const parsed = service.parseBackup(legacy);
    expect(parsed.sourceFormat).toBe('legacy-workspace');
    expect(parsed.stats.openTabs).toBe(1);
    expect(parsed.stats.favoriteTools).toBe(1);
  });

  it('restores a validated IndexedDB backup and updates open, closed, and favorite state', async () => {
    const rawBackup = JSON.stringify({
      app: 'workbench',
      version: 1,
      exportedAt: '2026-12-01T12:00:00.000Z',
      data: {
        settings: {
          [FAVORITE_TOOLS_KEY]: ['sql-formatter'],
        },
        workspaces: {
          'workbench.instances': [
            {
              id: 'restored-open',
              toolType: 'json-formatter',
              label: 'Restored JSON',
              groupId: 'json',
              config: {},
              state: { input: { document: '{"a":1}' }, output: {}, options: {} },
            },
            {
              id: 'restored-closed',
              toolType: 'guid-generator',
              label: 'Closed GUID',
              groupId: 'general',
              config: {},
              state: { input: {}, output: {}, options: {} },
              closedAt: 1700000000000,
            },
          ],
          'workbench.active-instance': 'restored-open',
        },
      },
    });

    const parsed = service.parseBackup(rawBackup);
    await service.restoreBackupAsync(parsed);

    expect(service.openTabsCount()).toBe(1);
    expect(service.closedTabsCount()).toBe(1);
    expect(service.favoriteTools()).toEqual(['sql-formatter']);
    expect(instanceService.instances()[0].id).toBe('restored-open');
    expect(instanceService.archived()[0].id).toBe('restored-closed');
    // Stays on Home without leaking an active tool selection
    expect(instanceService.activeInstance()).toBeNull();
  });

  it('resets local preferences without removing open or recently closed tabs', async () => {
    instanceService.open('json-formatter', 'json');
    const closed = instanceService.open('sql-formatter', 'sql');
    instanceService.close(closed.id);

    service.toggleFavoriteTool('json-formatter');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    localStorage.setItem(EXTERNAL_FAVORITES_STORAGE_KEY, JSON.stringify(['https://example.com']));
    localStorage.setItem(DISMISSED_BANNERS_STORAGE_KEY, JSON.stringify(['Browser HTTP Client Limitations']));
    TestBed.flushEffects();

    await service.resetLocalPreferencesAsync();

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(EXTERNAL_FAVORITES_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(DISMISSED_BANNERS_STORAGE_KEY)).toBeNull();
    expect(service.favoriteTools()).toEqual([]);
    expect(service.openTabsCount()).toBe(1);
    expect(service.closedTabsCount()).toBe(1);
  });

  it('clears recently closed tabs while preserving open tabs and preferences', () => {
    instanceService.open('json-formatter', 'json');
    const closed = instanceService.open('sql-formatter', 'sql');
    instanceService.close(closed.id);
    service.toggleFavoriteTool('json-formatter');

    expect(service.closedTabsCount()).toBe(1);

    service.clearRecentlyClosedTabs();

    expect(service.closedTabsCount()).toBe(0);
    expect(service.openTabsCount()).toBe(1);
    expect(service.favoriteTools()).toEqual(['json-formatter']);
  });

  it('resets all app data across IndexedDB and localStorage', async () => {
    instanceService.open('json-formatter', 'json');
    const closed = instanceService.open('sql-formatter', 'sql');
    instanceService.close(closed.id);
    service.toggleFavoriteTool('json-formatter');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    localStorage.setItem(EXTERNAL_FAVORITES_STORAGE_KEY, JSON.stringify(['https://example.com']));
    localStorage.setItem(LOCAL_FEEDBACK_STORAGE_KEY, JSON.stringify([{ id: 'fb1' }]));
    localStorage.setItem(DISMISSED_BANNERS_STORAGE_KEY, JSON.stringify(['Browser HTTP Client Limitations']));
    TestBed.flushEffects();

    await service.resetAppDataAsync();
    TestBed.flushEffects();

    const snapshot = await storage.exportAllAsync();
    expect(snapshot.settings).toEqual({});
    expect(snapshot.workspaces).toEqual({});
    expect(service.openTabsCount()).toBe(0);
    expect(service.closedTabsCount()).toBe(0);
    expect(service.favoriteTools()).toEqual([]);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(EXTERNAL_FAVORITES_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(LOCAL_FEEDBACK_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(DISMISSED_BANNERS_STORAGE_KEY)).toBeNull();
  });

  it('calculates app size from Cache Storage and user data from IndexedDB plus localStorage', async () => {
    instanceService.open('json-formatter', 'json');
    service.toggleFavoriteTool('json-formatter');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    TestBed.flushEffects();

    const originalCaches = (globalThis as { caches?: CacheStorage }).caches;
    const mockCaches = {
      keys: vi.fn(async () => ['ngsw:app:data']),
      open: vi.fn(async () => ({
        matchAll: vi.fn(async () => [
          new Response('a'.repeat(1024)),
          { type: 'opaque' } as Response,
        ]),
      })),
    };
    Object.defineProperty(globalThis, 'caches', {
      value: mockCaches,
      configurable: true,
      writable: true,
    });

    try {
      const usage = await service.getStorageUsageAsync();
      expect(usage.appSizeBytes).toBe(1024);
      expect(usage.indexedDbBytes).toBeGreaterThan(0);
      expect(usage.localStorageBytes).toBe(THEME_STORAGE_KEY.length + 'dark'.length);
      expect(usage.userDataBytes).toBe(usage.indexedDbBytes + usage.localStorageBytes);
      expect(usage.totalSizeBytes).toBe(usage.appSizeBytes + usage.userDataBytes);
    } finally {
      Object.defineProperty(globalThis, 'caches', {
        value: originalCaches,
        configurable: true,
        writable: true,
      });
    }
  });

  it('supports Auto light/dark defaults and Custom background/primary themes with auto contrast', async () => {
    service.selectAutoLightPreset('parchment');
    service.selectAutoDarkPreset('charcoal');
    TestBed.flushEffects();

    expect(service.computedTheme().mode).toBe('auto');
    expect(service.computedTheme().label).toBe('Auto');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('dark-theme')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#212121');
    expect(localStorage.getItem(THEME_VARS_STORAGE_KEY)).toBeTruthy();

    service.toggleTheme();
    TestBed.flushEffects();
    expect(service.isDark()).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#fdf6e3');

    service.setCustomTheme('#0f172a', '#38bdf8');
    TestBed.flushEffects();
    expect(service.isDark()).toBe(true);
    expect(service.computedTheme().label).toBe('Custom');

    await service.resetLocalPreferencesAsync();
    TestBed.flushEffects();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(THEME_VARS_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('');
  });
});
