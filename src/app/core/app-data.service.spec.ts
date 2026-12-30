import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppDataService,
  DISMISSED_BANNERS_STORAGE_KEY,
  EXTERNAL_FAVORITES_STORAGE_KEY,
  FAVORITE_TOOLS_KEY,
  LOCAL_FEEDBACK_STORAGE_KEY,
  RECENT_TOOLS_KEY,
  SEASONAL_ANIMATIONS_STORAGE_KEY,
  SEASONAL_ENABLED_STORAGE_KEY,
  SEASONAL_INTENSITY_STORAGE_KEY,
  SEASONAL_THEME_STORAGE_KEY,
  SNOWFALL_ENABLED_STORAGE_KEY,
  SNOWFALL_INTENSITY_STORAGE_KEY,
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

  it('manual seasonal theme preference takes precedence and Automatic can be restored', () => {
    service.setSeasonalThemePreference('christmas');
    expect(service.seasonalThemePreference()).toBe('christmas');
    expect(service.activeSeasonalTheme().id).toBe('christmas');

    service.setSeasonalThemePreference('none');
    expect(service.seasonalThemePreference()).toBe('none');
    expect(service.activeSeasonalTheme().id).toBe('none');

    service.setSeasonalThemePreference('automatic');
    expect(service.seasonalThemePreference()).toBe('automatic');
  });

  it('synchronizes seasonalEffectsEnabled and seasonalEffectIntensity signals on restore without reload', async () => {
    service.setSeasonalEffectsEnabled(true);
    service.setSeasonalEffectIntensity('normal');
    TestBed.flushEffects();

    const parsed = service.parseBackup(
      JSON.stringify({
        app: 'workbench',
        version: 1,
        exportedAt: '2026-12-25T12:00:00.000Z',
        data: {
          settings: {
            [SEASONAL_ENABLED_STORAGE_KEY]: false,
            [SEASONAL_ANIMATIONS_STORAGE_KEY]: false,
            [SEASONAL_INTENSITY_STORAGE_KEY]: 'heavy',
            [SEASONAL_THEME_STORAGE_KEY]: 'christmas',
          },
          workspaces: {},
        },
      }),
    );

    await service.restoreBackupAsync(parsed);

    expect(service.seasonalEffectsEnabled()).toBe(false);
    expect(service.seasonalAnimationsEnabled()).toBe(false);
    expect(service.seasonalEffectIntensity()).toBe('heavy');
    expect(service.seasonalThemePreference()).toBe('christmas');
    expect(service.activeSeasonalTheme().id).toBe('christmas');

    // Legacy snowfall keys inside a backup also sync immediately
    const legacyBackup = service.parseBackup(
      JSON.stringify({
        app: 'workbench',
        version: 1,
        exportedAt: '2026-12-25T12:05:00.000Z',
        data: {
          settings: {
            [SNOWFALL_ENABLED_STORAGE_KEY]: true,
            [SNOWFALL_INTENSITY_STORAGE_KEY]: 'light',
          },
          workspaces: {},
        },
      }),
    );

    await service.restoreBackupAsync(legacyBackup);

    expect(service.seasonalEffectsEnabled()).toBe(true);
    expect(service.seasonalAnimationsEnabled()).toBe(true);
    expect(service.seasonalEffectIntensity()).toBe('light');
  });

  it('resets local preferences without removing open or recently closed tabs', async () => {
    instanceService.open('json-formatter', 'json');
    const closed = instanceService.open('sql-formatter', 'sql');
    instanceService.close(closed.id);

    service.toggleFavoriteTool('json-formatter');
    service.recordRecentTool('curl-converter');
    service.setSeasonalEffectsEnabled(false);
    service.setSeasonalAnimationsEnabled(false);
    service.setSeasonalEffectIntensity('heavy');
    service.setSeasonalThemePreference('sankranti');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    localStorage.setItem(EXTERNAL_FAVORITES_STORAGE_KEY, JSON.stringify(['https://example.com']));
    localStorage.setItem(DISMISSED_BANNERS_STORAGE_KEY, JSON.stringify(['Browser HTTP Client Limitations']));
    TestBed.flushEffects();

    await service.resetLocalPreferencesAsync();

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(EXTERNAL_FAVORITES_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(DISMISSED_BANNERS_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(RECENT_TOOLS_KEY)).toBeNull();
    expect(service.favoriteTools()).toEqual([]);
    expect(service.recentTools()).toEqual([]);
    expect(service.seasonalEffectsEnabled()).toBe(true);
    expect(service.seasonalAnimationsEnabled()).toBe(true);
    expect(service.seasonalEffectIntensity()).toBe('normal');
    expect(service.seasonalThemePreference()).toBe('automatic');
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
    service.recordRecentTool('curl-converter');
    service.setSeasonalEffectsEnabled(false);
    service.setSeasonalAnimationsEnabled(false);
    service.setSeasonalEffectIntensity('light');
    service.setSeasonalThemePreference('none');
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
    expect(service.recentTools()).toEqual([]);
    expect(service.seasonalEffectsEnabled()).toBe(true);
    expect(service.seasonalAnimationsEnabled()).toBe(true);
    expect(service.seasonalEffectIntensity()).toBe('normal');
    expect(service.seasonalThemePreference()).toBe('automatic');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(EXTERNAL_FAVORITES_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(LOCAL_FEEDBACK_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(DISMISSED_BANNERS_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(RECENT_TOOLS_KEY)).toBeNull();
  });

  it('persists seasonal preferences and migrates legacy snowfall keys on hydration', async () => {
    await storage.setAsync(SNOWFALL_ENABLED_STORAGE_KEY, false, 'settings');
    await storage.setAsync(SNOWFALL_INTENSITY_STORAGE_KEY, 'heavy', 'settings');
    await storage.deleteAsync(SEASONAL_ENABLED_STORAGE_KEY, 'settings');
    await storage.deleteAsync(SEASONAL_INTENSITY_STORAGE_KEY, 'settings');

    // Re-run hydration against a fresh injector sharing the same storage
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: WorkspaceStorage, useValue: storage },
        ToolInstanceService,
        AppDataService,
        { provide: Router, useValue: router },
      ],
    });
    const rehydrated = TestBed.inject(AppDataService);
    await rehydrated.ready;

    expect(rehydrated.seasonalEffectsEnabled()).toBe(false);
    expect(rehydrated.seasonalEffectIntensity()).toBe('heavy');
    expect(
      await storage.getAsync<boolean | null>(SEASONAL_ENABLED_STORAGE_KEY, null, 'settings'),
    ).toBe(false);
    expect(
      await storage.getAsync<string | null>(SEASONAL_INTENSITY_STORAGE_KEY, null, 'settings'),
    ).toBe('heavy');
    expect(rehydrated.seasonalThemePreference()).toBe('automatic');
    expect(
      await storage.getAsync<string | null>(SEASONAL_THEME_STORAGE_KEY, null, 'settings'),
    ).toBe('automatic');
  });

  it('does not let hydration overwrite seasonal changes made during initialization', async () => {
    await storage.setAsync(SEASONAL_ENABLED_STORAGE_KEY, false, 'settings');
    await storage.setAsync(SEASONAL_INTENSITY_STORAGE_KEY, 'heavy', 'settings');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: WorkspaceStorage, useValue: storage },
        ToolInstanceService,
        AppDataService,
        { provide: Router, useValue: router },
      ],
    });

    const fresh = TestBed.inject(AppDataService);
    fresh.setSeasonalEffectsEnabled(true);
    await fresh.ready;

    expect(fresh.seasonalEffectsEnabled()).toBe(true);
    expect(fresh.seasonalEffectIntensity()).toBe('heavy');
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

  it('supports Light, Dark, and Auto modes with independent persistent colors and OS change handling', async () => {
    service.setThemeMode('auto');
    service.setLightPrimaryColor('#14b8a6');
    service.setDarkPrimaryColor('#bd93f9');
    service.setLightBackgroundColor('#fdf6e3');
    service.setDarkBackgroundColor('#262626');
    TestBed.flushEffects();

    expect(service.computedTheme().mode).toBe('auto');
    expect(service.computedTheme().label).toBe('Auto');
    expect(service.themePreference()).toEqual({
      mode: 'auto',
      lightPrimary: '#14b8a6',
      darkPrimary: '#bd93f9',
      lightBackground: '#fdf6e3',
      darkBackground: '#262626',
    });
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeTruthy();

    // Switching OS preference updates Auto mode immediately
    service.systemPrefersDark.set(true);
    TestBed.flushEffects();
    expect(service.isDark()).toBe(true);
    expect(service.computedTheme().primary).toBe('#bd93f9');
    expect(document.documentElement.classList.contains('dark-theme')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#262626');
    expect(localStorage.getItem(THEME_VARS_STORAGE_KEY)).toBeTruthy();

    service.systemPrefersDark.set(false);
    TestBed.flushEffects();
    expect(service.isDark()).toBe(false);
    expect(service.computedTheme().primary).toBe('#14b8a6');
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#fdf6e3');

    // Switching to Dark ignores OS light preference and preserves colors
    service.setThemeMode('dark');
    service.systemPrefersDark.set(false);
    TestBed.flushEffects();
    expect(service.isDark()).toBe(true);
    expect(service.computedTheme().primary).toBe('#bd93f9');
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#262626');
    expect(service.themePreference().lightBackground).toBe('#fdf6e3');

    // Switching to Light ignores OS dark preference and preserves colors
    service.setThemeMode('light');
    service.systemPrefersDark.set(true);
    TestBed.flushEffects();
    expect(service.isDark()).toBe(false);
    expect(service.computedTheme().primary).toBe('#14b8a6');
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#fdf6e3');
    expect(service.themePreference().darkBackground).toBe('#262626');

    // Switching back to Auto follows OS again
    service.setThemeMode('auto');
    TestBed.flushEffects();
    service.systemPrefersDark.set(true);
    TestBed.flushEffects();
    expect(service.isDark()).toBe(true);

    // Updating primary updates only active (dark) primary
    service.setPrimaryColor('#38bdf8');
    TestBed.flushEffects();
    expect(service.computedTheme().darkPrimary).toBe('#38bdf8');
    expect(service.computedTheme().lightPrimary).toBe('#14b8a6');

    // Updating only light background leaves dark background unchanged
    service.setLightBackgroundColor('#eef2f6');
    expect(service.themePreference().darkBackground).toBe('#262626');

    // Non-curated arbitrary background colors are ignored
    service.setLightBackgroundColor('#123456');
    service.setDarkBackgroundColor('#ffffff');
    expect(service.themePreference().lightBackground).toBe('#eef2f6');
    expect(service.themePreference().darkBackground).toBe('#262626');

    await service.resetLocalPreferencesAsync();
    TestBed.flushEffects();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(THEME_VARS_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('');
  });

  it('attaches the prefers-color-scheme listener only while Auto mode is active', () => {
    const addSpy = vi.fn();
    const removeSpy = vi.fn();
    const originalMatchMedia = window.matchMedia;

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: addSpy,
      removeEventListener: removeSpy,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const localService = TestBed.inject(AppDataService);
      TestBed.flushEffects();

      expect(localService.themePreference().mode).toBe('auto');
      expect(addSpy).toHaveBeenCalledTimes(1);
      expect(removeSpy).toHaveBeenCalledTimes(0);

      localService.setThemeMode('dark');
      TestBed.flushEffects();
      expect(removeSpy).toHaveBeenCalledTimes(1);

      localService.setThemeMode('light');
      TestBed.flushEffects();
      expect(addSpy).toHaveBeenCalledTimes(1);
      expect(removeSpy).toHaveBeenCalledTimes(1);

      localService.setThemeMode('auto');
      TestBed.flushEffects();
      expect(addSpy).toHaveBeenCalledTimes(2);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('flushes pending tab changes automatically during backup creation without flushEffects', async () => {
    const tab = instanceService.open('json-formatter', 'json');
    service.toggleFavoriteTool('sql-formatter');

    const { backup, stats } = await service.createBackupAsync();
    const saved = backup.data.workspaces['workbench.instances'] as Array<{ id: string }>;

    expect(stats.openTabs).toBe(1);
    expect(saved.map((i) => i.id)).toEqual([tab.id]);
    expect(backup.data.settings[FAVORITE_TOOLS_KEY]).toEqual(['sql-formatter']);
  });

  it('replaces existing open and closed tabs on restore instead of merging them', async () => {
    const existingOpen = instanceService.open('json-formatter', 'json');
    const existingClosed = instanceService.open('guid-generator', 'general');
    instanceService.close(existingClosed.id);
    service.toggleFavoriteTool('json-formatter');
    TestBed.flushEffects();

    const parsed = service.parseBackup(
      JSON.stringify({
        app: 'workbench',
        version: 1,
        exportedAt: '2026-12-01T12:00:00.000Z',
        data: {
          settings: { [FAVORITE_TOOLS_KEY]: ['sql-formatter'] },
          workspaces: {
            'workbench.instances': [
              {
                id: 'backup-tab-1',
                toolType: 'sql-formatter',
                label: 'SQL Tab',
                groupId: 'sql',
                config: {},
                state: { input: { document: 'SELECT 1;' }, output: {}, options: {} },
              },
            ],
          },
        },
      }),
    );

    const stats = await service.restoreBackupAsync(parsed);
    TestBed.flushEffects();

    expect(stats.openTabs).toBe(1);
    expect(stats.closedTabs).toBe(0);
    expect(instanceService.instances().map((i) => i.id)).toEqual(['backup-tab-1']);
    expect(instanceService.instances().some((i) => i.id === existingOpen.id)).toBe(false);
    expect(instanceService.archived()).toEqual([]);
    expect(service.favoriteTools()).toEqual(['sql-formatter']);
  });

  it('propagates quota and transaction failures during restore and preserves existing workspace', async () => {
    const existing = instanceService.open('json-formatter', 'json');
    service.toggleFavoriteTool('json-formatter');
    TestBed.flushEffects();

    const parsed = service.parseBackup(
      JSON.stringify({
        app: 'workbench',
        version: 1,
        exportedAt: '2026-12-01T12:00:00.000Z',
        data: {
          settings: { [FAVORITE_TOOLS_KEY]: ['sql-formatter'] },
          workspaces: {
            'workbench.instances': [
              {
                id: 'new-tab',
                toolType: 'sql-formatter',
                label: 'SQL',
                groupId: 'sql',
                config: {},
                state: { input: {}, output: {}, options: {} },
              },
            ],
          },
        },
      }),
    );

    vi.spyOn(storage, 'replaceAllAsync').mockRejectedValueOnce(
      Object.assign(new Error('Storage quota exceeded'), { name: 'QuotaExceededError' }),
    );

    await expect(service.restoreBackupAsync(parsed)).rejects.toMatchObject({
      name: 'QuotaExceededError',
    });

    expect(instanceService.instances().map((i) => i.id)).toEqual([existing.id]);
    expect(service.favoriteTools()).toEqual(['json-formatter']);

    vi.spyOn(storage, 'replaceAllAsync').mockRejectedValueOnce(
      Object.assign(new Error('Transaction aborted'), { name: 'AbortError' }),
    );
    await expect(service.restoreBackupAsync(parsed)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(instanceService.instances().map((i) => i.id)).toEqual([existing.id]);
  });

  it('fails restore when verification detects mismatched persisted workspace data', async () => {
    const parsed = service.parseBackup(
      JSON.stringify({
        app: 'workbench',
        version: 1,
        exportedAt: '2026-12-01T12:00:00.000Z',
        data: {
          settings: { [FAVORITE_TOOLS_KEY]: ['sql-formatter'] },
          workspaces: {
            'workbench.instances': [
              {
                id: 'expected-tab',
                toolType: 'sql-formatter',
                label: 'SQL',
                groupId: 'sql',
                config: {},
                state: { input: {}, output: {}, options: {} },
              },
            ],
          },
        },
      }),
    );

    vi.spyOn(storage, 'replaceAllAsync').mockResolvedValueOnce(undefined);
    vi.spyOn(storage, 'exportAllAsync').mockResolvedValueOnce({
      settings: {},
      workspaces: {},
    });

    await expect(service.restoreBackupAsync(parsed)).rejects.toThrow(
      'Restored workspace verification failed',
    );
  });

  it('propagates transaction failures on backup creation and data reset', async () => {
    vi.spyOn(storage, 'exportAllAsync').mockRejectedValueOnce(
      Object.assign(new Error('IndexedDB read failed'), { name: 'AbortError' }),
    );
    await expect(service.createBackupAsync()).rejects.toMatchObject({ name: 'AbortError' });

    vi.spyOn(storage, 'clearAllAsync').mockRejectedValueOnce(
      Object.assign(new Error('IndexedDB clear failed'), { name: 'AbortError' }),
    );
    await expect(service.resetAppDataAsync()).rejects.toMatchObject({ name: 'AbortError' });
  });
});
