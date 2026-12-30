import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import {
  type ComputedTheme,
  DARK_BACKGROUND_PRESETS,
  DARK_PRIMARY_PRESETS,
  LIGHT_BACKGROUND_PRESETS,
  LIGHT_PRIMARY_PRESETS,
  PRIMARY_PRESETS,
  SYSTEM_CSS_VAR_KEYS,
  type ThemeMode,
  type ThemePreference,
  computeTheme,
  createDefaultThemePreference,
  findPrimaryPresetById,
  isDarkBackground,
  normalizeHexColor,
  parseThemePreference,
  serializeThemePreference,
} from './engines/theme-engine';
import { ToolInstanceService, type ToolInstance } from './tool/tool-instance';
import { resolveToolMigration } from './tool/tool-migration';
import { findToolDefinition, toolLabelFor } from './tool/tool-registry';
import { defaultToolStateFor } from './tool/tool-state-defaults';
import { ActiveOperationsService } from './active-operations.service';
import {
  isSeasonalThemePreference,
  resolveSeasonalTheme,
  type SeasonalThemePreference,
} from './seasonal-theme';
import { type IndexedDbSnapshot, WorkspaceStorage } from './workspace-storage';

export const THEME_STORAGE_KEY = 'workbench.theme';
export const THEME_VARS_STORAGE_KEY = 'workbench.theme.vars';
export const FAVORITE_TOOLS_KEY = 'workbench.favorite-tools';
export const RECENT_TOOLS_KEY = 'workbench.recent-tools';
export const MAX_RECENT_TOOLS = 6;
export const EXTERNAL_FAVORITES_STORAGE_KEY = 'workbench_fav_external_tools';
export const LOCAL_FEEDBACK_STORAGE_KEY = 'workbench_local_feedback';
export const DISMISSED_BANNERS_STORAGE_KEY = 'workbench.dismissed-banners';
export const SEASONAL_ENABLED_STORAGE_KEY = 'workbench.seasonal.enabled';
export const SEASONAL_ANIMATIONS_STORAGE_KEY = 'workbench.seasonal.animations';
export const SEASONAL_INTENSITY_STORAGE_KEY = 'workbench.seasonal.intensity';
export const SEASONAL_THEME_STORAGE_KEY = 'workbench.seasonal.theme';
/** @deprecated Legacy Christmas storage keys migrated automatically on hydration. */
export const SNOWFALL_ENABLED_STORAGE_KEY = 'workbench.snowfall.enabled';
/** @deprecated Legacy Christmas storage keys migrated automatically on hydration. */
export const SNOWFALL_INTENSITY_STORAGE_KEY = 'workbench.snowfall.intensity';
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

export type SeasonalEffectIntensity = 'light' | 'normal' | 'heavy';
/** @deprecated Use SeasonalEffectIntensity instead. */
export type SnowfallIntensity = SeasonalEffectIntensity;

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

function deepValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => deepValuesEqual(item, b[idx]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const aKeys = Object.keys(aObj);
    const bKeys = Object.keys(bObj);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every(
      (key) => Object.prototype.hasOwnProperty.call(bObj, key) && deepValuesEqual(aObj[key], bObj[key]),
    );
  }
  return false;
}

function normalizeInstances(rawInstances: unknown): ToolInstance[] {
  if (!Array.isArray(rawInstances)) {
    throw new Error('Backup contains an invalid instances list.');
  }

  const seenIds = new Set<string>();
  const normalized: ToolInstance[] = [];
  for (const item of rawInstances) {
    if (!isPlainObject(item)) continue;
    const id = typeof item['id'] === 'string' ? item['id'].trim() : '';
    const rawToolType = typeof item['toolType'] === 'string' ? item['toolType'].trim() : '';
    if (!id || !rawToolType || seenIds.has(id)) continue;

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

    seenIds.add(id);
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
  private readonly destroyRef = inject(DestroyRef);
  private readonly storage = inject(WorkspaceStorage);
  private readonly instanceService = inject(ToolInstanceService);
  private readonly router = inject(Router, { optional: true });
  private readonly activeOps = inject(ActiveOperationsService, { optional: true });

  private favoritesDirtyBeforeHydration = false;
  private seasonalEnabledDirtyBeforeHydration = false;
  private seasonalAnimationsDirtyBeforeHydration = false;
  private seasonalIntensityDirtyBeforeHydration = false;
  private seasonalThemeDirtyBeforeHydration = false;
  private seasonalDateTimer: ReturnType<typeof setTimeout> | null = null;
  private mediaQueryList: MediaQueryList | null = null;
  private mediaChangeHandler: ((event: MediaQueryListEvent) => void) | null = null;
  private lastAppliedThemeSignature: string | null = null;
  readonly ready: Promise<void>;
  readonly storageWarning = this.storage.storageWarning;

  readonly lightBackgroundPresets = LIGHT_BACKGROUND_PRESETS;
  readonly darkBackgroundPresets = DARK_BACKGROUND_PRESETS;
  readonly lightPrimaryPresets = LIGHT_PRIMARY_PRESETS;
  readonly darkPrimaryPresets = DARK_PRIMARY_PRESETS;
  readonly primaryPresets = PRIMARY_PRESETS;
  readonly systemPrefersDark = signal<boolean>(this.getSystemPrefersDark());
  readonly themePreference = signal<ThemePreference>(this.loadThemePreference());
  readonly computedTheme = computed<ComputedTheme>(() =>
    computeTheme(this.themePreference(), this.systemPrefersDark()),
  );
  readonly isDark = computed<boolean>(() => this.computedTheme().isDark);
  readonly favoriteTools = signal<string[]>(this.storage.get<string[]>(FAVORITE_TOOLS_KEY, []));
  readonly favoriteToolsSet = computed(() => new Set(this.favoriteTools()));
  readonly recentTools = signal<string[]>(this.readInitialRecentTools());
  readonly seasonalThemePreference = signal<SeasonalThemePreference>(
    this.readInitialSeasonalThemePreference(),
  );
  readonly activeSeasonalTheme = signal(
    resolveSeasonalTheme(this.readInitialSeasonalThemePreference(), new Date()),
  );
  readonly seasonalEffectsEnabled = signal<boolean>(
    this.readInitialSeasonalEnabled(),
  );
  readonly seasonalAnimationsEnabled = signal<boolean>(
    this.readInitialSeasonalAnimationsEnabled(),
  );
  readonly seasonalEffectIntensity = signal<SeasonalEffectIntensity>(
    this.readInitialSeasonalIntensity(),
  );

  readonly openTabsCount = computed(() => this.instanceService.instances().length);
  readonly closedTabsCount = computed(() => this.instanceService.archived().length);
  readonly favoriteToolsCount = computed(() => this.favoriteTools().length);
  readonly archivedTabs = this.instanceService.archived;

  constructor() {
    effect(() => {
      const mode = this.themePreference().mode;
      untracked(() => this.syncSystemSchemeListener(mode === 'auto'));
    });

    effect(() => {
      this.applyThemeToDocument(this.computedTheme());
    });

    this.registerStorageThemeListener();
    this.registerSeasonalThemeLifecycle();
    this.refreshActiveSeasonalTheme();
    this.ready = Promise.all([
      this.hydrateFavoritesAsync(),
      this.hydrateSeasonalAsync(),
    ]).then(() => undefined);
  }

  private getSystemPrefersDark(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ?? false;
  }

  private syncSystemSchemeListener(active: boolean): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    if (active) {
      if (!this.mediaQueryList) {
        this.mediaQueryList = window.matchMedia('(prefers-color-scheme: dark)');
      }
      if (!this.mediaChangeHandler) {
        this.mediaChangeHandler = (event: MediaQueryListEvent) => {
          this.systemPrefersDark.set(event.matches);
        };
        this.mediaQueryList.addEventListener?.('change', this.mediaChangeHandler);
      }
      const currentMatches = this.mediaQueryList.matches ?? false;
      if (this.systemPrefersDark() !== currentMatches) {
        this.systemPrefersDark.set(currentMatches);
      }
    } else if (this.mediaQueryList && this.mediaChangeHandler) {
      this.mediaQueryList.removeEventListener?.('change', this.mediaChangeHandler);
      this.mediaChangeHandler = null;
    }
  }

  private registerStorageThemeListener(): void {
    if (typeof window === 'undefined') return;

    this.destroyRef.onDestroy(() => {
      this.syncSystemSchemeListener(false);
    });

    const onStorageChange = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        this.themePreference.set(this.loadThemePreference());
      }
    };
    window.addEventListener?.('storage', onStorageChange);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener?.('storage', onStorageChange);
    });
  }

  private loadThemePreference(): ThemePreference {
    try {
      if (typeof localStorage !== 'undefined') {
        return parseThemePreference(
          localStorage.getItem(THEME_STORAGE_KEY),
          this.systemPrefersDark(),
        );
      }
    } catch {
      // Ignore storage access failures.
    }
    return createDefaultThemePreference();
  }

  private applyThemeToDocument(theme: ComputedTheme): void {
    const schemeMetaContent = theme.mode === 'auto' ? 'light dark' : theme.colorScheme;
    const signature = JSON.stringify({
      isDark: theme.isDark,
      scheme: schemeMetaContent,
      builtin: theme.useBuiltinMaterialTokens,
      meta: theme.metaThemeColor,
      vars: theme.useBuiltinMaterialTokens ? null : theme.cssVars,
    });
    if (signature === this.lastAppliedThemeSignature) {
      return;
    }
    this.lastAppliedThemeSignature = signature;

    const root = this.document?.documentElement;
    const body = this.document?.body;

    root?.classList?.toggle('dark-theme', theme.isDark);
    body?.classList?.toggle('dark-theme', theme.isDark);

    const rootStyle = root?.style;
    if (rootStyle) {
      if (theme.useBuiltinMaterialTokens) {
        for (const key of SYSTEM_CSS_VAR_KEYS) {
          rootStyle.removeProperty(key);
        }
      } else {
        for (const key of SYSTEM_CSS_VAR_KEYS) {
          const val = theme.cssVars[key];
          if (val) {
            rootStyle.setProperty(key, val);
          } else {
            rootStyle.removeProperty(key);
          }
        }
      }
    }

    const schemeMeta = this.document?.querySelector?.('meta[name="color-scheme"]');
    if (schemeMeta) {
      schemeMeta.setAttribute('content', schemeMetaContent);
    }

    const themeMeta = this.document?.querySelector?.('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', theme.metaThemeColor);
    }

    try {
      if (typeof localStorage !== 'undefined') {
        if (theme.useBuiltinMaterialTokens) {
          localStorage.removeItem(THEME_VARS_STORAGE_KEY);
        } else {
          localStorage.setItem(
            THEME_VARS_STORAGE_KEY,
            JSON.stringify({ isDark: theme.isDark, vars: theme.cssVars }),
          );
        }
      }
    } catch {
      // Ignore storage access failures.
    }
  }

  private persistThemePreference(pref: ThemePreference): void {
    this.themePreference.set(pref);
    const serialized = serializeThemePreference(pref);
    try {
      if (typeof localStorage !== 'undefined') {
        if (serialized === null) {
          localStorage.removeItem(THEME_STORAGE_KEY);
          localStorage.removeItem(THEME_VARS_STORAGE_KEY);
        } else {
          localStorage.setItem(THEME_STORAGE_KEY, serialized);
        }
      }
    } catch {
      // Ignore storage access failures.
    }
  }

  private async hydrateFavoritesAsync(): Promise<void> {
    try {
      const saved = await this.storage.getAsync<string[]>(FAVORITE_TOOLS_KEY, [], 'settings');
      if (this.favoritesDirtyBeforeHydration) return;
      if (Array.isArray(saved)) {
        this.favoriteTools.set(normalizeFavoriteTools(saved));
      }
    } catch {
      // Keep default favorites if initial read fails; WorkspaceStorage records warning.
    }
  }

  private readInitialSeasonalEnabled(): boolean {
    const current = this.storage.get<unknown>(SEASONAL_ENABLED_STORAGE_KEY, null);
    if (typeof current === 'boolean') return current;
    const legacy = this.storage.get<unknown>(SNOWFALL_ENABLED_STORAGE_KEY, null);
    if (typeof legacy === 'boolean') return legacy;
    return true;
  }

  private readInitialSeasonalAnimationsEnabled(): boolean {
    const current = this.storage.get<unknown>(SEASONAL_ANIMATIONS_STORAGE_KEY, null);
    return typeof current === 'boolean' ? current : true;
  }

  private readInitialSeasonalIntensity(): SeasonalEffectIntensity {
    const current = this.storage.get<unknown>(SEASONAL_INTENSITY_STORAGE_KEY, null);
    if (this.isValidSeasonalIntensity(current)) return current;
    const legacy = this.storage.get<unknown>(SNOWFALL_INTENSITY_STORAGE_KEY, null);
    if (this.isValidSeasonalIntensity(legacy)) return legacy;
    return 'normal';
  }

  private readInitialSeasonalThemePreference(): SeasonalThemePreference {
    const current = this.storage.get<unknown>(SEASONAL_THEME_STORAGE_KEY, null);
    return isSeasonalThemePreference(current) ? current : 'automatic';
  }

  private isValidSeasonalIntensity(value: unknown): value is SeasonalEffectIntensity {
    return value === 'light' || value === 'normal' || value === 'heavy';
  }

  private normalizeSeasonalIntensity(value: unknown): SeasonalEffectIntensity {
    return this.isValidSeasonalIntensity(value) ? value : 'normal';
  }

  private async hydrateSeasonalAsync(): Promise<void> {
    try {
      const [
        storedEnabled,
        storedAnimations,
        storedIntensity,
        storedTheme,
        legacyEnabled,
        legacyIntensity,
      ] = await Promise.all([
        this.storage.getAsync<unknown>(SEASONAL_ENABLED_STORAGE_KEY, null, 'settings'),
        this.storage.getAsync<unknown>(SEASONAL_ANIMATIONS_STORAGE_KEY, null, 'settings'),
        this.storage.getAsync<unknown>(SEASONAL_INTENSITY_STORAGE_KEY, null, 'settings'),
        this.storage.getAsync<unknown>(SEASONAL_THEME_STORAGE_KEY, null, 'settings'),
        this.storage.getAsync<unknown>(SNOWFALL_ENABLED_STORAGE_KEY, null, 'settings'),
        this.storage.getAsync<unknown>(SNOWFALL_INTENSITY_STORAGE_KEY, null, 'settings'),
      ]);

      if (!this.seasonalEnabledDirtyBeforeHydration) {
        if (typeof storedEnabled === 'boolean') {
          this.seasonalEffectsEnabled.set(storedEnabled);
        } else if (typeof legacyEnabled === 'boolean') {
          this.seasonalEffectsEnabled.set(legacyEnabled);
          await this.storage.setAsync(SEASONAL_ENABLED_STORAGE_KEY, legacyEnabled, 'settings');
        }
      }

      if (!this.seasonalAnimationsDirtyBeforeHydration && typeof storedAnimations === 'boolean') {
        this.seasonalAnimationsEnabled.set(storedAnimations);
      }

      if (!this.seasonalIntensityDirtyBeforeHydration) {
        if (storedIntensity !== null) {
          this.seasonalEffectIntensity.set(this.normalizeSeasonalIntensity(storedIntensity));
        } else if (this.isValidSeasonalIntensity(legacyIntensity)) {
          this.seasonalEffectIntensity.set(legacyIntensity);
          await this.storage.setAsync(SEASONAL_INTENSITY_STORAGE_KEY, legacyIntensity, 'settings');
        }
      }

      if (!this.seasonalThemeDirtyBeforeHydration) {
        if (isSeasonalThemePreference(storedTheme)) {
          this.seasonalThemePreference.set(storedTheme);
        } else {
          this.seasonalThemePreference.set('automatic');
          await this.storage.setAsync(SEASONAL_THEME_STORAGE_KEY, 'automatic', 'settings');
        }
        this.refreshActiveSeasonalTheme();
      }
    } catch {
      // Defaults remain enabled/normal/automatic if initial read fails.
    }
  }

  setSeasonalEffectsEnabled(enabled: boolean): void {
    this.seasonalEnabledDirtyBeforeHydration = true;
    this.seasonalEffectsEnabled.set(enabled);
    this.storage.set(SEASONAL_ENABLED_STORAGE_KEY, enabled, 'settings');
  }

  setSeasonalAnimationsEnabled(enabled: boolean): void {
    this.seasonalAnimationsDirtyBeforeHydration = true;
    this.seasonalAnimationsEnabled.set(enabled);
    this.storage.set(SEASONAL_ANIMATIONS_STORAGE_KEY, enabled, 'settings');
  }

  setSeasonalEffectIntensity(intensity: SeasonalEffectIntensity): void {
    this.seasonalIntensityDirtyBeforeHydration = true;
    this.seasonalEffectIntensity.set(intensity);
    this.storage.set(SEASONAL_INTENSITY_STORAGE_KEY, intensity, 'settings');
  }

  setSeasonalThemePreference(preference: SeasonalThemePreference): void {
    this.seasonalThemeDirtyBeforeHydration = true;
    this.seasonalThemePreference.set(preference);
    this.storage.set(SEASONAL_THEME_STORAGE_KEY, preference, 'settings');
    this.refreshActiveSeasonalTheme();
  }

  refreshActiveSeasonalTheme(): void {
    const now = new Date();
    this.activeSeasonalTheme.set(
      resolveSeasonalTheme(this.seasonalThemePreference(), now),
    );
    this.scheduleNextSeasonalDateCheck(now);
  }

  private registerSeasonalThemeLifecycle(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') this.refreshActiveSeasonalTheme();
    };
    const onWindowFocus = () => this.refreshActiveSeasonalTheme();

    document.addEventListener?.('visibilitychange', onVisibilityChange);
    window.addEventListener?.('focus', onWindowFocus);
    const onStorageChange = (event: StorageEvent) => {
      if (event.key === SEASONAL_THEME_STORAGE_KEY || event.key === null) {
        this.seasonalThemePreference.set(this.readInitialSeasonalThemePreference());
        this.refreshActiveSeasonalTheme();
      }
    };
    window.addEventListener?.('storage', onStorageChange);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener?.('visibilitychange', onVisibilityChange);
      window.removeEventListener?.('focus', onWindowFocus);
      window.removeEventListener?.('storage', onStorageChange);
      if (this.seasonalDateTimer !== null) clearTimeout(this.seasonalDateTimer);
    });
  }

  private scheduleNextSeasonalDateCheck(now: Date): void {
    if (typeof window === 'undefined') return;
    if (this.seasonalDateTimer !== null) clearTimeout(this.seasonalDateTimer);

    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      1,
    );
    const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());
    this.seasonalDateTimer = setTimeout(() => {
      this.seasonalDateTimer = null;
      this.refreshActiveSeasonalTheme();
    }, delay);
  }

  toggleTheme(): void {
    const nextMode: ThemeMode = this.computedTheme().isDark ? 'light' : 'dark';
    this.persistThemePreference({
      ...this.themePreference(),
      mode: nextMode,
    });
  }

  setThemeMode(mode: ThemeMode): void {
    const current = this.themePreference();
    if (mode === current.mode) return;
    this.persistThemePreference({
      ...current,
      mode,
    });
  }

  setSystemTheme(): void {
    this.persistThemePreference(createDefaultThemePreference());
  }

  selectLightPrimaryPreset(presetId: string): void {
    const preset = findPrimaryPresetById(presetId);
    if (!preset) return;
    this.setLightPrimaryColor(preset.color);
  }

  selectDarkPrimaryPreset(presetId: string): void {
    const preset = findPrimaryPresetById(presetId);
    if (!preset) return;
    this.setDarkPrimaryColor(preset.color);
  }

  selectPrimaryPreset(presetId: string): void {
    const preset = findPrimaryPresetById(presetId);
    if (!preset) return;
    this.setPrimaryColor(preset.color);
  }

  selectLightBackgroundPreset(presetId: string): void {
    const preset = this.lightBackgroundPresets.find((p) => p.id === presetId);
    if (!preset) return;
    this.setLightBackgroundColor(preset.color);
  }

  selectDarkBackgroundPreset(presetId: string): void {
    const preset = this.darkBackgroundPresets.find((p) => p.id === presetId);
    if (!preset) return;
    this.setDarkBackgroundColor(preset.color);
  }

  setLightPrimaryColor(primary: string): void {
    const current = this.themePreference();
    const normalized = normalizeHexColor(primary);
    if (!normalized || normalized === current.lightPrimary) return;
    this.persistThemePreference({
      ...current,
      lightPrimary: normalized,
    });
  }

  setDarkPrimaryColor(primary: string): void {
    const current = this.themePreference();
    const normalized = normalizeHexColor(primary);
    if (!normalized || normalized === current.darkPrimary) return;
    this.persistThemePreference({
      ...current,
      darkPrimary: normalized,
    });
  }

  setPrimaryColor(primary: string): void {
    if (this.computedTheme().resolvedMode === 'dark') {
      this.setDarkPrimaryColor(primary);
    } else {
      this.setLightPrimaryColor(primary);
    }
  }

  setLightBackgroundColor(background: string): void {
    const current = this.themePreference();
    const normalized = normalizeHexColor(background);
    if (
      !normalized ||
      normalized === current.lightBackground ||
      !this.lightBackgroundPresets.some((p) => p.color.toLowerCase() === normalized)
    ) {
      return;
    }
    this.persistThemePreference({
      ...current,
      lightBackground: normalized,
    });
  }

  setDarkBackgroundColor(background: string): void {
    const current = this.themePreference();
    const normalized = normalizeHexColor(background);
    if (
      !normalized ||
      normalized === current.darkBackground ||
      !this.darkBackgroundPresets.some((p) => p.color.toLowerCase() === normalized)
    ) {
      return;
    }
    this.persistThemePreference({
      ...current,
      darkBackground: normalized,
    });
  }

  setCustomTheme(background: string, primary: string): void {
    const current = this.themePreference();
    const bg = normalizeHexColor(background) ?? this.computedTheme().background;
    const pri = normalizeHexColor(primary) ?? this.computedTheme().primary;
    const darkBg = isDarkBackground(bg);
    const validLightBg = this.lightBackgroundPresets.some((p) => p.color.toLowerCase() === bg)
      ? bg
      : current.lightBackground;
    const validDarkBg = this.darkBackgroundPresets.some((p) => p.color.toLowerCase() === bg)
      ? bg
      : current.darkBackground;
    this.persistThemePreference({
      mode: darkBg ? 'dark' : 'light',
      lightPrimary: darkBg ? current.lightPrimary : pri,
      darkPrimary: darkBg ? pri : current.darkPrimary,
      lightBackground: darkBg ? current.lightBackground : validLightBg,
      darkBackground: darkBg ? validDarkBg : current.darkBackground,
    });
  }

  resetThemePreference(): void {
    this.setSystemTheme();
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

  private readInitialRecentTools(): string[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(RECENT_TOOLS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
        .slice(0, MAX_RECENT_TOOLS);
    } catch {
      return [];
    }
  }

  recordRecentTool(toolType: string): void {
    const trimmed = (toolType || '').trim();
    if (!trimmed) return;
    const next = [trimmed, ...this.recentTools().filter((t) => t !== trimmed)].slice(
      0,
      MAX_RECENT_TOOLS,
    );
    this.recentTools.set(next);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
      }
    } catch {
      // Ignore storage access failures.
    }
  }

  private trackOperation<T>(label: string, work: () => Promise<T>): Promise<T> {
    return this.activeOps ? this.activeOps.track(label, work) : work();
  }

  private verifySnapshotMatches(actual: IndexedDbSnapshot, expected: IndexedDbSnapshot): void {
    const verifyTable = (table: 'settings' | 'workspaces') => {
      const actualRec = actual[table];
      const expectedRec = expected[table];
      const expectedKeys = Object.keys(expectedRec).filter(
        (key) => !FORBIDDEN_KEYS.has(key) && expectedRec[key] !== undefined,
      );
      const actualKeys = Object.keys(actualRec).filter((key) => !FORBIDDEN_KEYS.has(key));
      if (actualKeys.length !== expectedKeys.length) {
        throw new Error(
          `Restored workspace verification failed for "${table}": expected ${expectedKeys.length} keys, found ${actualKeys.length}.`,
        );
      }
      for (const key of expectedKeys) {
        if (!Object.prototype.hasOwnProperty.call(actualRec, key)) {
          throw new Error(
            `Restored workspace verification failed for "${table}": missing key "${key}".`,
          );
        }
        if (!deepValuesEqual(actualRec[key], expectedRec[key])) {
          throw new Error(
            `Restored workspace verification failed for "${table}": value mismatch for "${key}".`,
          );
        }
      }
    };

    verifyTable('settings');
    verifyTable('workspaces');
  }

  private verifyRestoredRuntime(
    expectedSnapshot: IndexedDbSnapshot,
    expectedFavorites: string[],
    actualFavorites: string[],
  ): void {
    const expectedInstances = Array.isArray(expectedSnapshot.workspaces[INSTANCES_KEY])
      ? (expectedSnapshot.workspaces[INSTANCES_KEY] as ToolInstance[])
      : [];
    const expectedIds = new Set(expectedInstances.map((inst) => inst.id));
    const actualInstances = [
      ...this.instanceService.instances(),
      ...this.instanceService.archived(),
    ];
    const actualIds = new Set(actualInstances.map((inst) => inst.id));

    if (actualIds.size !== expectedIds.size) {
      throw new Error(
        `Restored workspace verification failed: expected ${expectedIds.size} tool tabs, found ${actualIds.size}.`,
      );
    }
    for (const id of expectedIds) {
      if (!actualIds.has(id)) {
        throw new Error(
          `Restored workspace verification failed: missing restored tab "${id}".`,
        );
      }
    }

    if (!deepValuesEqual(actualFavorites, expectedFavorites)) {
      throw new Error(
        'Restored workspace verification failed: favorite tools do not match backup.',
      );
    }
  }

  async createBackupAsync(): Promise<{
    backup: WorkbenchBackup;
    json: string;
    filename: string;
    stats: BackupStats;
  }> {
    return this.trackOperation('backup', async () => {
      await Promise.allSettled([this.ready, this.instanceService.ready]);
      await this.instanceService.flushAsync();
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
    });
  }

  async downloadBackupAsync(): Promise<BackupStats> {
    return this.trackOperation('backup', async () => {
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
          setTimeout(() => URL.revokeObjectURL(url), 0);
        }
      }
      return stats;
    });
  }

  parseBackup(raw: string): ParsedBackup {
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new Error('Backup file is empty.');
    }
    if (utf8ByteLength(raw) > MAX_BACKUP_BYTES) {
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
    return this.trackOperation('restore', async () => {
      await Promise.allSettled([this.ready, this.instanceService.ready]);
      await this.instanceService.flushAsync();
      await this.storage.replaceAllAsync(parsed.backup.data);

      const persisted = await this.storage.exportAllAsync();
      this.verifySnapshotMatches(persisted, parsed.backup.data);

      await this.instanceService.rehydrate({ replace: true });

      const storedFavoritesRaw = await this.storage.getAsync<unknown>(
        FAVORITE_TOOLS_KEY,
        [],
        'settings',
      );
      const actualFavorites = Array.isArray(storedFavoritesRaw)
        ? normalizeFavoriteTools(storedFavoritesRaw)
        : [];
      const expectedFavoritesRaw = parsed.backup.data.settings[FAVORITE_TOOLS_KEY];
      const expectedFavorites = Array.isArray(expectedFavoritesRaw)
        ? normalizeFavoriteTools(expectedFavoritesRaw)
        : [];

      this.verifyRestoredRuntime(parsed.backup.data, expectedFavorites, actualFavorites);

      const currentUrl = (this.router?.url || '').split('?')[0].split('#')[0];
      if (!currentUrl || currentUrl === '/') {
        this.instanceService.clearSelection();
      }

      this.favoritesDirtyBeforeHydration = true;
      this.favoriteTools.set(actualFavorites);

      const restoredEnabled =
        typeof persisted.settings[SEASONAL_ENABLED_STORAGE_KEY] === 'boolean'
          ? (persisted.settings[SEASONAL_ENABLED_STORAGE_KEY] as boolean)
          : typeof persisted.settings[SNOWFALL_ENABLED_STORAGE_KEY] === 'boolean'
            ? (persisted.settings[SNOWFALL_ENABLED_STORAGE_KEY] as boolean)
            : true;

      const restoredAnimations =
        typeof persisted.settings[SEASONAL_ANIMATIONS_STORAGE_KEY] === 'boolean'
          ? (persisted.settings[SEASONAL_ANIMATIONS_STORAGE_KEY] as boolean)
          : true;

      const storedIntensity = persisted.settings[SEASONAL_INTENSITY_STORAGE_KEY];
      const legacyIntensity = persisted.settings[SNOWFALL_INTENSITY_STORAGE_KEY];
      const restoredIntensity: SeasonalEffectIntensity = this.isValidSeasonalIntensity(
        storedIntensity,
      )
        ? storedIntensity
        : this.isValidSeasonalIntensity(legacyIntensity)
          ? legacyIntensity
          : 'normal';
      const restoredTheme = persisted.settings[SEASONAL_THEME_STORAGE_KEY];
      const restoredThemePreference: SeasonalThemePreference =
        isSeasonalThemePreference(restoredTheme) ? restoredTheme : 'automatic';

      this.seasonalEnabledDirtyBeforeHydration = true;
      this.seasonalAnimationsDirtyBeforeHydration = true;
      this.seasonalIntensityDirtyBeforeHydration = true;
      this.seasonalThemeDirtyBeforeHydration = true;
      this.seasonalEffectsEnabled.set(restoredEnabled);
      this.seasonalAnimationsEnabled.set(restoredAnimations);
      this.seasonalEffectIntensity.set(restoredIntensity);
      this.seasonalThemePreference.set(restoredThemePreference);
      this.refreshActiveSeasonalTheme();

      return {
        openTabs: this.instanceService.instances().length,
        closedTabs: this.instanceService.archived().length,
        favoriteTools: actualFavorites.length,
        settingsKeys: Object.keys(persisted.settings).length,
        workspaceKeys: Object.keys(persisted.workspaces).length,
        exportedAt: parsed.stats.exportedAt,
      };
    });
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
    await this.trackOperation('reset-preferences', async () => {
      this.seasonalEnabledDirtyBeforeHydration = true;
      this.seasonalAnimationsDirtyBeforeHydration = true;
      this.seasonalIntensityDirtyBeforeHydration = true;
      this.seasonalThemeDirtyBeforeHydration = true;
      this.favoritesDirtyBeforeHydration = true;
      await Promise.allSettled([this.ready]);
      await Promise.all([
        this.storage.deleteAsync(FAVORITE_TOOLS_KEY, 'settings'),
        this.storage.deleteAsync(SEASONAL_ENABLED_STORAGE_KEY, 'settings'),
        this.storage.deleteAsync(SEASONAL_ANIMATIONS_STORAGE_KEY, 'settings'),
        this.storage.deleteAsync(SEASONAL_INTENSITY_STORAGE_KEY, 'settings'),
        this.storage.deleteAsync(SEASONAL_THEME_STORAGE_KEY, 'settings'),
        this.storage.deleteAsync(SNOWFALL_ENABLED_STORAGE_KEY, 'settings'),
        this.storage.deleteAsync(SNOWFALL_INTENSITY_STORAGE_KEY, 'settings'),
      ]);
      this.resetThemePreference();
      this.seasonalEffectsEnabled.set(true);
      this.seasonalAnimationsEnabled.set(true);
      this.seasonalEffectIntensity.set('normal');
      this.seasonalThemePreference.set('automatic');
      this.refreshActiveSeasonalTheme();
      this.favoriteTools.set([]);
      this.recentTools.set([]);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(EXTERNAL_FAVORITES_STORAGE_KEY);
          localStorage.removeItem(DISMISSED_BANNERS_STORAGE_KEY);
          localStorage.removeItem(RECENT_TOOLS_KEY);
        }
      } catch {
        // Ignore storage access failures.
      }
    });
  }

  async resetAppDataAsync(): Promise<void> {
    await this.trackOperation('reset-app-data', async () => {
      this.seasonalEnabledDirtyBeforeHydration = true;
      this.seasonalAnimationsDirtyBeforeHydration = true;
      this.seasonalIntensityDirtyBeforeHydration = true;
      this.seasonalThemeDirtyBeforeHydration = true;
      this.favoritesDirtyBeforeHydration = true;
      await Promise.allSettled([this.ready, this.instanceService.ready]);
      await this.instanceService.flushAsync();
      await this.storage.clearAllAsync();
      this.instanceService.resetAll();
      this.seasonalEffectsEnabled.set(true);
      this.seasonalAnimationsEnabled.set(true);
      this.seasonalEffectIntensity.set('normal');
      this.seasonalThemePreference.set('automatic');
      this.refreshActiveSeasonalTheme();
      this.favoriteTools.set([]);
      this.recentTools.set([]);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(THEME_STORAGE_KEY);
          localStorage.removeItem(THEME_VARS_STORAGE_KEY);
          localStorage.removeItem(EXTERNAL_FAVORITES_STORAGE_KEY);
          localStorage.removeItem(LOCAL_FEEDBACK_STORAGE_KEY);
          localStorage.removeItem(DISMISSED_BANNERS_STORAGE_KEY);
          localStorage.removeItem(RECENT_TOOLS_KEY);
        }
      } catch {
        // Ignore storage access failures.
      }
      this.themePreference.set(createDefaultThemePreference());
    });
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
