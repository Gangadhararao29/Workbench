import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ToolInstanceService, type ToolInstance } from './tool/tool-instance';
import { resolveToolMigration } from './tool/tool-migration';
import { findToolDefinition, toolLabelFor } from './tool/tool-registry';
import { defaultToolStateFor } from './tool/tool-state-defaults';
import { type IndexedDbSnapshot, WorkspaceStorage } from './workspace-storage';

export const THEME_STORAGE_KEY = 'workbench.theme';
export const FAVORITE_TOOLS_KEY = 'workbench.favorite-tools';
export const EXTERNAL_FAVORITES_STORAGE_KEY = 'workbench_fav_external_tools';
export const LOCAL_FEEDBACK_STORAGE_KEY = 'workbench_local_feedback';
export const DISMISSED_BANNERS_STORAGE_KEY = 'workbench.dismissed-banners';
const INSTANCES_KEY = 'workbench.instances';
const ACTIVE_INSTANCE_KEY = 'workbench.active-instance';
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface WorkbenchBackup {
  app: 'workbench';
  version: 1;
  exportedAt: string;
  data: IndexedDbSnapshot;
}

export interface BackupStats {
  openTabs: number;
  closedTabs: number;
  favoriteTools: number;
  settingsKeys: number;
  workspaceKeys: number;
  exportedAt: string;
}

export interface ParsedBackup {
  backup: WorkbenchBackup;
  stats: BackupStats;
  sourceFormat: 'indexeddb-v1' | 'legacy-workspace';
}

export interface AppStorageUsage {
  appSizeBytes: number;
  userDataBytes: number;
  totalSizeBytes: number;
  indexedDbBytes: number;
  localStorageBytes: number;
}

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(value: string): number {
  if (!value) return 0;
  return textEncoder ? textEncoder.encode(value).byteLength : value.length * 2;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonValue(item));
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    clean[key] = sanitizeJsonValue(entry);
  }
  return clean;
}

function sanitizeRecord(value: Record<string, unknown>): Record<string, unknown> {
  return sanitizeJsonValue(value) as Record<string, unknown>;
}

function normalizeInstances(rawInstances: unknown): ToolInstance[] {
  if (!Array.isArray(rawInstances)) {
    throw new Error('Backup contains an invalid instances list.');
  }

  const normalized: ToolInstance[] = [];
  for (const item of rawInstances) {
    if (!isPlainObject(item)) continue;
    const id = typeof item['id'] === 'string' ? item['id'].trim() : '';
    const rawToolType = typeof item['toolType'] === 'string' ? item['toolType'].trim() : '';
    if (!id || !rawToolType) continue;

    const rawState = isPlainObject(item['state']) ? item['state'] : {};
    const defaultsBefore = defaultToolStateFor(rawToolType) ?? { input: {}, output: {}, options: {} };
    const preMigrationState = {
      input: isPlainObject(rawState['input']) ? sanitizeRecord(rawState['input']) : { ...defaultsBefore.input },
      output: isPlainObject(rawState['output']) ? sanitizeRecord(rawState['output']) : { ...defaultsBefore.output },
      options: isPlainObject(rawState['options']) ? sanitizeRecord(rawState['options']) : { ...defaultsBefore.options },
    };

    const migrated = resolveToolMigration(rawToolType, preMigrationState);
    const toolType = migrated.toolType;
    const def = findToolDefinition(toolType);
    if (!def) continue;

    const defaults = defaultToolStateFor(toolType) ?? { input: {}, output: {}, options: {} };
    const state = migrated.state
      ? {
          input: { ...defaults.input, ...migrated.state.input },
          output: { ...defaults.output, ...migrated.state.output },
          options: { ...defaults.options, ...migrated.state.options },
        }
      : defaults;

    const instance: ToolInstance = {
      id,
      toolType,
      label: typeof item['label'] === 'string' && item['label'].trim() ? item['label'].trim() : toolLabelFor(toolType),
      groupId: def.group.id,
      config: isPlainObject(item['config']) ? sanitizeRecord(item['config']) : {},
      state,
      version: typeof item['version'] === 'number' && Number.isFinite(item['version']) ? item['version'] : 1,
      createdAt: typeof item['createdAt'] === 'number' && Number.isFinite(item['createdAt']) ? item['createdAt'] : Date.now(),
    };

    if (typeof item['closedAt'] === 'number' && Number.isFinite(item['closedAt'])) {
      instance.closedAt = item['closedAt'];
    }

    normalized.push(instance);
  }

  return normalized;
}

function normalizeFavoriteTools(rawFavorites: unknown): string[] {
  if (rawFavorites === undefined) return [];
  if (!Array.isArray(rawFavorites)) {
    throw new Error('Backup contains an invalid favorite tools list.');
  }
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const item of rawFavorites) {
    if (typeof item !== 'string') continue;
    const resolvedType = resolveToolMigration(item).toolType;
    if (!findToolDefinition(resolvedType) || seen.has(resolvedType)) continue;
    seen.add(resolvedType);
    valid.push(resolvedType);
  }
  return valid;
}

@Injectable({ providedIn: 'root' })
export class AppDataService {
  private readonly document = inject(DOCUMENT);
  private readonly storage = inject(WorkspaceStorage);
  private readonly instanceService = inject(ToolInstanceService);
  private readonly router = inject(Router, { optional: true });

  private favoritesDirtyBeforeHydration = false;
  readonly ready: Promise<void>;

  readonly isDark = signal<boolean>(this.loadTheme());
  readonly favoriteTools = signal<string[]>(this.storage.get<string[]>(FAVORITE_TOOLS_KEY, []));
  readonly favoriteToolsSet = computed(() => new Set(this.favoriteTools()));

  readonly openTabsCount = computed(() => this.instanceService.instances().length);
  readonly closedTabsCount = computed(() => this.instanceService.archived().length);
  readonly favoriteToolsCount = computed(() => this.favoriteTools().length);
  readonly archivedTabs = this.instanceService.archived;

  constructor() {
    effect(() => {
      const dark = this.isDark();
      this.document?.documentElement?.classList?.toggle('dark-theme', dark);
      this.document?.body?.classList?.toggle('dark-theme', dark);
    });

    this.ready = this.hydrateFavoritesAsync();
  }

  private getSystemPrefersDark(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ?? false;
  }

  private loadTheme(): boolean {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === 'dark') return true;
        if (saved === 'light') return false;
      }
    } catch {
      // Ignore storage access failures.
    }
    return this.getSystemPrefersDark();
  }

  private async hydrateFavoritesAsync(): Promise<void> {
    const saved = await this.storage.getAsync<string[]>(FAVORITE_TOOLS_KEY, [], 'settings');
    if (this.favoritesDirtyBeforeHydration) return;
    if (Array.isArray(saved)) {
      this.favoriteTools.set(normalizeFavoriteTools(saved));
    }
  }

  toggleTheme(): void {
    const next = !this.isDark();
    this.isDark.set(next);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
      }
    } catch {
      // Ignore storage access failures.
    }
  }

  resetThemePreference(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(THEME_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access failures.
    }
    this.isDark.set(this.getSystemPrefersDark());
  }

  isFavoriteTool(toolType: string): boolean {
    return this.favoriteToolsSet().has(toolType);
  }

  toggleFavoriteTool(toolType: string): void {
    this.favoritesDirtyBeforeHydration = true;
    const nextSet = new Set(this.favoriteTools());
    if (nextSet.has(toolType)) {
      nextSet.delete(toolType);
    } else {
      nextSet.add(toolType);
    }
    const next = [...nextSet];
    this.favoriteTools.set(next);
    this.storage.set(FAVORITE_TOOLS_KEY, next, 'settings');
  }

  async createBackupAsync(): Promise<{
    backup: WorkbenchBackup;
    json: string;
    filename: string;
    stats: BackupStats;
  }> {
    const snapshot = await this.storage.exportAllAsync();
    const exportedAt = new Date().toISOString();
    const backup: WorkbenchBackup = {
      app: 'workbench',
      version: 1,
      exportedAt,
      data: snapshot,
    };

    const instances = Array.isArray(snapshot.workspaces[INSTANCES_KEY])
      ? (snapshot.workspaces[INSTANCES_KEY] as ToolInstance[])
      : [];
    const favorites = Array.isArray(snapshot.settings[FAVORITE_TOOLS_KEY])
      ? (snapshot.settings[FAVORITE_TOOLS_KEY] as string[])
      : [];

    const stats: BackupStats = {
      openTabs: instances.filter((i) => !i?.closedAt).length,
      closedTabs: instances.filter((i) => Boolean(i?.closedAt)).length,
      favoriteTools: favorites.length,
      settingsKeys: Object.keys(snapshot.settings).length,
      workspaceKeys: Object.keys(snapshot.workspaces).length,
      exportedAt,
    };

    const stamp = exportedAt.slice(0, 19).replace(/[:T]/g, '-');
    return {
      backup,
      json: JSON.stringify(backup, null, 2),
      filename: `workbench-backup-${stamp}.json`,
      stats,
    };
  }

  async downloadBackupAsync(): Promise<BackupStats> {
    const { json, filename, stats } = await this.createBackupAsync();
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      try {
        const anchor = this.document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.style.display = 'none';
        this.document.body?.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return stats;
  }

  parseBackup(raw: string): ParsedBackup {
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new Error('Backup file is empty.');
    }
    if (raw.length > MAX_BACKUP_BYTES) {
      throw new Error('Backup file exceeds the 25 MB size limit.');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('Backup file is not valid JSON.');
    }

    const sanitized = sanitizeJsonValue(parsed);
    if (!isPlainObject(sanitized)) {
      throw new Error('Backup file must contain a JSON object.');
    }

    if (sanitized['app'] === 'workbench') {
      if (sanitized['version'] !== 1) {
        throw new Error(`Unsupported backup version: ${String(sanitized['version'])}.`);
      }
      if (!isPlainObject(sanitized['data'])) {
        throw new Error('Backup data section is missing or invalid.');
      }
      const rawSettings = sanitized['data']['settings'];
      const rawWorkspaces = sanitized['data']['workspaces'];
      if (!isPlainObject(rawSettings) || !isPlainObject(rawWorkspaces)) {
        throw new Error('Backup must contain settings and workspaces tables.');
      }

      const settings = sanitizeRecord(rawSettings);
      const workspaces = sanitizeRecord(rawWorkspaces);

      const instances =
        INSTANCES_KEY in workspaces ? normalizeInstances(workspaces[INSTANCES_KEY]) : [];
      if (INSTANCES_KEY in workspaces) {
        if (instances.length > 0) {
          workspaces[INSTANCES_KEY] = instances;
        } else {
          delete workspaces[INSTANCES_KEY];
        }
      }

      const rawActive = workspaces[ACTIVE_INSTANCE_KEY];
      if (ACTIVE_INSTANCE_KEY in workspaces) {
        const validActive =
          typeof rawActive === 'string' &&
          instances.some((inst) => inst.id === rawActive && !inst.closedAt);
        if (validActive) {
          workspaces[ACTIVE_INSTANCE_KEY] = rawActive;
        } else {
          delete workspaces[ACTIVE_INSTANCE_KEY];
        }
      }

      const favorites =
        FAVORITE_TOOLS_KEY in settings
          ? normalizeFavoriteTools(settings[FAVORITE_TOOLS_KEY])
          : [];
      if (FAVORITE_TOOLS_KEY in settings) {
        settings[FAVORITE_TOOLS_KEY] = favorites;
      }

      const exportedAt =
        typeof sanitized['exportedAt'] === 'string' && sanitized['exportedAt'].trim()
          ? sanitized['exportedAt']
          : new Date().toISOString();

      return {
        backup: {
          app: 'workbench',
          version: 1,
          exportedAt,
          data: { settings, workspaces },
        },
        stats: {
          openTabs: instances.filter((i) => !i.closedAt).length,
          closedTabs: instances.filter((i) => Boolean(i.closedAt)).length,
          favoriteTools: favorites.length,
          settingsKeys: Object.keys(settings).length,
          workspaceKeys: Object.keys(workspaces).length,
          exportedAt,
        },
        sourceFormat: 'indexeddb-v1',
      };
    }

    if (sanitized['app'] === undefined && Array.isArray(sanitized['instances'])) {
      const instances = normalizeInstances(sanitized['instances']);
      const favorites = normalizeFavoriteTools(sanitized['favorites']);
      const settings: Record<string, unknown> =
        favorites.length > 0 ? { [FAVORITE_TOOLS_KEY]: favorites } : {};
      const workspaces: Record<string, unknown> =
        instances.length > 0 ? { [INSTANCES_KEY]: instances } : {};
      const exportedAt = new Date().toISOString();

      return {
        backup: {
          app: 'workbench',
          version: 1,
          exportedAt,
          data: { settings, workspaces },
        },
        stats: {
          openTabs: instances.filter((i) => !i.closedAt).length,
          closedTabs: instances.filter((i) => Boolean(i.closedAt)).length,
          favoriteTools: favorites.length,
          settingsKeys: Object.keys(settings).length,
          workspaceKeys: Object.keys(workspaces).length,
          exportedAt,
        },
        sourceFormat: 'legacy-workspace',
      };
    }

    throw new Error('Unrecognized backup file format.');
  }

  async restoreBackupAsync(parsed: ParsedBackup): Promise<BackupStats> {
    await this.storage.replaceAllAsync(parsed.backup.data);
    await this.instanceService.rehydrate();

    const currentUrl = (this.router?.url || '').split('?')[0].split('#')[0];
    if (!currentUrl || currentUrl === '/') {
      this.instanceService.clearSelection();
    }

    const restoredFavorites = parsed.backup.data.settings[FAVORITE_TOOLS_KEY];
    this.favoritesDirtyBeforeHydration = true;
    this.favoriteTools.set(
      Array.isArray(restoredFavorites) ? normalizeFavoriteTools(restoredFavorites) : [],
    );

    return parsed.stats;
  }

  reopenClosedTab(id: string): ToolInstance | null {
    const reopened = this.instanceService.reopen(id);
    if (reopened) {
      void this.router?.navigate(['/tools', reopened.toolType]);
    }
    return reopened;
  }

  deleteClosedTab(id: string): void {
    this.instanceService.deleteArchived(id);
  }

  clearRecentlyClosedTabs(): void {
    this.instanceService.clearArchived();
  }

  async resetLocalPreferencesAsync(): Promise<void> {
    this.resetThemePreference();
    this.favoritesDirtyBeforeHydration = true;
    this.favoriteTools.set([]);
    await this.storage.deleteAsync(FAVORITE_TOOLS_KEY, 'settings');
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(EXTERNAL_FAVORITES_STORAGE_KEY);
        localStorage.removeItem(DISMISSED_BANNERS_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access failures.
    }
  }

  async resetAppDataAsync(): Promise<void> {
    await this.storage.clearAllAsync();
    this.instanceService.resetAll();
    this.favoritesDirtyBeforeHydration = true;
    this.favoriteTools.set([]);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(THEME_STORAGE_KEY);
        localStorage.removeItem(EXTERNAL_FAVORITES_STORAGE_KEY);
        localStorage.removeItem(LOCAL_FEEDBACK_STORAGE_KEY);
        localStorage.removeItem(DISMISSED_BANNERS_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access failures.
    }
    this.isDark.set(this.getSystemPrefersDark());
  }

  /**
   * Computes current browser storage usage split into cached app assets (Cache Storage)
   * and user data (IndexedDB + localStorage).
   */
  async getStorageUsageAsync(): Promise<AppStorageUsage> {
    await Promise.allSettled([this.ready, this.instanceService.ready]);
    const [indexedDb, appSizeBytes] = await Promise.all([
      this.storage.getUsageBytesAsync(),
      this.measureCacheStorageBytesAsync(),
    ]);
    const localStorageBytes = this.measureLocalStorageBytes();
    const userDataBytes = indexedDb.totalBytes + localStorageBytes;
    return {
      appSizeBytes,
      userDataBytes,
      totalSizeBytes: appSizeBytes + userDataBytes,
      indexedDbBytes: indexedDb.totalBytes,
      localStorageBytes,
    };
  }

  private measureLocalStorageBytes(): number {
    try {
      if (typeof localStorage === 'undefined') return 0;
      let bytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key === null) continue;
        const value = localStorage.getItem(key) ?? '';
        bytes += utf8ByteLength(key) + utf8ByteLength(value);
      }
      return bytes;
    } catch {
      return 0;
    }
  }

  private async measureCacheStorageBytesAsync(): Promise<number> {
    try {
      if (typeof caches === 'undefined' || typeof caches.keys !== 'function') {
        return 0;
      }
      const cacheNames = await caches.keys();
      const cacheSizes = await Promise.all(
        cacheNames.map(async (name) => {
          try {
            const cache = await caches.open(name);
            const responses =
              typeof cache.matchAll === 'function'
                ? await cache.matchAll()
                : await Promise.all((await cache.keys()).map((req) => cache.match(req)));
            const entrySizes = await Promise.all(
              responses
                .filter((res): res is Response => Boolean(res))
                .map((res) => this.getResponseByteLengthAsync(res)),
            );
            return entrySizes.reduce((sum, size) => sum + size, 0);
          } catch {
            return 0;
          }
        }),
      );
      return cacheSizes.reduce((sum, size) => sum + size, 0);
    } catch {
      return 0;
    }
  }

  private async getResponseByteLengthAsync(response: Response): Promise<number> {
    try {
      if (response.type === 'opaque') return 0;
      const target = typeof response.clone === 'function' ? response.clone() : response;
      if (typeof target.blob === 'function') {
        const blob = await target.blob();
        if (blob && typeof blob.size === 'number' && Number.isFinite(blob.size)) {
          return blob.size;
        }
      }
      const contentLength = response.headers?.get?.('content-length');
      if (contentLength) {
        const parsed = Number(contentLength);
        if (Number.isFinite(parsed) && parsed > 0) {
          return parsed;
        }
      }
    } catch {
      // Skip unreadable cache entries.
    }
    return 0;
  }
}
