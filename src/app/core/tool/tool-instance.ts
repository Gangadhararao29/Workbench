import { Injectable, signal, computed, effect } from '@angular/core';
import {
  defaultConfigFor,
  findToolDefinition,
  hasSidebarOptions,
  isSidebarOpenByDefault,
  supportsMultipleTabs,
  ToolDefinition,
} from './tool-registry';
import { WorkspaceStorage } from '../workspace-storage';
import { resolveToolMigration } from './tool-migration';
import { defaultToolStateFor } from './tool-state-defaults';
import type { ToolStateSnapshot } from './tool-state';

export interface ToolInstance {
  id: string;
  toolType: string;
  label: string;
  groupId: string;
  config: Record<string, any>;
  state: ToolStateSnapshot;
  version?: number;
  createdAt?: number;
  closedAt?: number;
}

const STORAGE_KEY = 'workbench.instances';
const ACTIVE_STORAGE_KEY = 'workbench.active-instance';
const MAX_ARCHIVED = 50;

@Injectable({ providedIn: 'root' })
export class ToolInstanceService {
  private _instances = signal<ToolInstance[]>([]);
  private _activeId = signal<string | null>(null);
  private hydrated = signal(false);
  private hydrating = false;
  private hydrationFailed = false;
  private lastPersistedInstances: ToolInstance[] | undefined;
  private lastPersistedActiveId: string | null | undefined;
  readonly ready: Promise<void>;

  searchQuery = signal('');
  rightDrawerOpened = signal(false);

  instances = computed(() => this._instances().filter((i) => !i.closedAt));
  archived = computed(() =>
    this._instances()
      .filter((i) => i.closedAt)
      .sort((a, b) => b.closedAt! - a.closedAt!),
  );
  recent = computed(() => [...this.instances()].reverse());
  activeInstance = computed(() => this._instances().find((i) => i.id === this._activeId()) ?? null);
  selectedInstance = computed(() => this.activeInstance());

  activeToolDef = computed<ToolDefinition | null>(() => {
    const inst = this.activeInstance();
    if (!inst) return null;
    return findToolDefinition(inst.toolType)?.tool ?? null;
  });

  hasOptions = computed(() => {
    const inst = this.activeInstance();
    if (!inst) return false;
    return hasSidebarOptions(inst.toolType);
  });

  constructor(private storage: WorkspaceStorage) {
    this._instances.set([]);
    try {
      effect(() => {
        if (!this.hydrated() || this.hydrationFailed) return;
        this.syncInstancesToStorage(this._instances());
      });
      effect(() => {
        if (!this.hydrated() || this.hydrationFailed) return;
        this.syncActiveIdToStorage(this._activeId());
      });
    } catch {
      // Handled when constructed outside of Angular injection context in unit tests
    }
    this.ready = this.hydrateFromIndexedDb(false);
  }

  private syncInstancesToStorage(instances: ToolInstance[]): void {
    if (this.lastPersistedInstances === instances) return;
    this.lastPersistedInstances = instances;
    if (instances.length === 0) {
      this.storage.remove(STORAGE_KEY, 'workspaces');
    } else {
      this.storage.set(STORAGE_KEY, instances, 'workspaces');
    }
  }

  private syncActiveIdToStorage(activeId: string | null): void {
    if (this.lastPersistedActiveId === activeId) return;
    this.lastPersistedActiveId = activeId;
    if (activeId === null) {
      this.storage.remove(ACTIVE_STORAGE_KEY, 'workspaces');
    } else {
      this.storage.set(ACTIVE_STORAGE_KEY, activeId, 'workspaces');
    }
  }

  private async hydrateFromIndexedDb(replace: boolean): Promise<void> {
    this.hydrating = true;
    try {
      const [instances, activeId] = await Promise.all([
        this.storage.getAsync<ToolInstance[]>(STORAGE_KEY, [], 'workspaces'),
        this.storage.getAsync<string | null>(ACTIVE_STORAGE_KEY, null, 'workspaces'),
      ]);
      const validInstances = instances
        .map((instance) => {
          const migrated = resolveToolMigration(instance.toolType, instance.state);
          const def = findToolDefinition(migrated.toolType);
          if (!def) return null;
          return {
            ...instance,
            toolType: migrated.toolType,
            groupId: def.group.id,
            state: migrated.state ?? instance.state,
          };
        })
        .filter((instance): instance is ToolInstance => instance !== null);
      const seenSingleTabTypes = new Set<string>();
      const preferredSingleTabIds = new Set<string>();
      if (activeId) {
        const activeCandidate = validInstances.find((i) => i.id === activeId && !i.closedAt);
        if (activeCandidate && !supportsMultipleTabs(activeCandidate.toolType)) {
          preferredSingleTabIds.add(activeCandidate.id);
          seenSingleTabTypes.add(activeCandidate.toolType);
        }
      }
      const archivedAt = Date.now();
      const normalizedInstances = validInstances.map((instance) => {
        if (instance.closedAt || supportsMultipleTabs(instance.toolType)) {
          return instance;
        }
        if (preferredSingleTabIds.has(instance.id)) {
          return instance;
        }
        if (seenSingleTabTypes.has(instance.toolType)) {
          return { ...instance, closedAt: archivedAt };
        }
        seenSingleTabTypes.add(instance.toolType);
        return instance;
      });

      const preHydrationInstances = replace ? [] : this._instances();
      const preHydrationActiveId = replace ? null : this._activeId();
      const mergedById = new Map<string, ToolInstance>();
      for (const inst of normalizedInstances) {
        mergedById.set(inst.id, inst);
      }
      for (const pre of preHydrationInstances) {
        if (!supportsMultipleTabs(pre.toolType)) {
          for (const [existingId, existing] of mergedById.entries()) {
            if (existing.toolType === pre.toolType && !existing.closedAt && existingId !== pre.id) {
              mergedById.set(existingId, { ...existing, closedAt: archivedAt });
            }
          }
        }
        mergedById.set(pre.id, pre);
      }
      const mergedInstances = Array.from(mergedById.values());
      const targetActiveId = preHydrationActiveId ?? activeId;
      const resolvedActiveId =
        targetActiveId &&
        mergedInstances.some((instance) => instance.id === targetActiveId && !instance.closedAt)
          ? targetActiveId
          : null;

      this.hydrationFailed = false;
      if (replace) {
        this.lastPersistedInstances = mergedInstances;
        this.lastPersistedActiveId = resolvedActiveId;
      } else {
        this.lastPersistedInstances = undefined;
        this.lastPersistedActiveId = undefined;
      }
      this._instances.set(mergedInstances);
      this._activeId.set(resolvedActiveId);
      this.hydrated.set(true);
    } catch (error) {
      if (replace) {
        throw error;
      }
      this.hydrationFailed = true;
    } finally {
      this.hydrating = false;
    }
  }

  async rehydrate(options?: { replace?: boolean }): Promise<void> {
    const replace = options?.replace ?? true;
    const wasHydrated = this.hydrated();
    this.hydrated.set(false);
    try {
      await this.hydrateFromIndexedDb(replace);
    } catch (error) {
      if (wasHydrated && !this.hydrationFailed) {
        this.hydrated.set(true);
      }
      throw error;
    }
  }

  /**
   * Synchronizes any pending reactive state into WorkspaceStorage and awaits
   * completion of all in-flight IndexedDB writes.
   */
  async flushAsync(): Promise<void> {
    if (!this.hydrating && !this.hydrated() && !this.hydrationFailed) {
      await this.ready;
    }
    if (this.hydrated() && !this.hydrationFailed) {
      this.syncInstancesToStorage(this._instances());
      this.syncActiveIdToStorage(this._activeId());
    }
    await this.storage.flushAsync();
  }

  open(toolType: string, groupId?: string): ToolInstance {
    const resolvedType = resolveToolMigration(toolType).toolType;
    if (!supportsMultipleTabs(resolvedType)) {
      const existing = this.instances().find((i) => i.toolType === resolvedType);
      if (existing) {
        this.select(existing.id);
        return existing;
      }
    }
    const def = findToolDefinition(resolvedType);
    const resolvedGroup = groupId || def?.group.id || 'general';

    const instance: ToolInstance = {
      id: crypto.randomUUID(),
      toolType: resolvedType,
      groupId: resolvedGroup,
      label: this.nextTabLabel(resolvedType),
      config: defaultConfigFor(resolvedType),
      state: defaultToolStateFor(resolvedType) ?? { input: {}, output: {}, options: {} },
      version: 1,
      createdAt: Date.now(),
    };

    this._instances.update((list) => [...list, instance]);
    this.select(instance.id);
    return instance;
  }

  clone(id: string): ToolInstance | null {
    const target = this._instances().find((i) => i.id === id);
    if (!target || !supportsMultipleTabs(target.toolType)) return null;
    const cloned: ToolInstance = {
      id: crypto.randomUUID(),
      toolType: target.toolType,
      groupId: target.groupId,
      label: this.nextTabLabel(target.toolType),
      config: JSON.parse(JSON.stringify(target.config || {})),
      state: target.state ? JSON.parse(JSON.stringify(target.state)) : {},
      version: target.version ?? 1,
      createdAt: Date.now(),
    };
    this._instances.update((list) => [...list, cloned]);
    this.select(cloned.id);
    return cloned;
  }

  private nextTabLabel(toolType: string): string {
    const existing = this.instances().filter((i) => i.toolType === toolType);
    const usedLabels = new Set(existing.map((i) => i.label));
    let maxIndex = 0;
    for (const inst of existing) {
      const match = /^Tab (\d+)$/i.exec(inst.label.trim());
      if (match) {
        maxIndex = Math.max(maxIndex, Number(match[1]));
      }
    }
    let next = Math.max(existing.length + 1, maxIndex + 1);
    while (usedLabels.has(`Tab ${next}`)) {
      next++;
    }
    return `Tab ${next}`;
  }

  close(id: string) {
    this._instances.update((list) => {
      const updated = list.map((i) => (i.id === id ? { ...i, closedAt: Date.now() } : i));
      const archivedCount = updated.filter((i) => i.closedAt).length;
      if (archivedCount > MAX_ARCHIVED) {
        const archived = updated
          .filter((i) => i.closedAt)
          .sort((a, b) => a.closedAt! - b.closedAt!);
        const toDrop = new Set(archived.slice(0, archivedCount - MAX_ARCHIVED).map((i) => i.id));
        return updated.filter((i) => !toDrop.has(i.id));
      }
      return updated;
    });

    if (this._activeId() === id) {
      const remaining = this.instances();
      const nextId = remaining.at(-1)?.id ?? null;
      if (nextId) {
        this.select(nextId);
      } else {
        this._activeId.set(null);
        this.rightDrawerOpened.set(false);
      }
    }
  }

  closeAll() {
    this.instances().forEach((instance) => this.close(instance.id));
    this._activeId.set(null);
    this.rightDrawerOpened.set(false);
  }

  reopen(id: string): ToolInstance | null {
    const target = this._instances().find((i) => i.id === id);
    if (!target) return null;
    const now = Date.now();
    const singleTab = !supportsMultipleTabs(target.toolType);
    this._instances.update((list) =>
      list.map((i) => {
        if (i.id === id) {
          return { ...i, closedAt: undefined };
        }
        if (singleTab && i.toolType === target.toolType && !i.closedAt) {
          return { ...i, closedAt: now };
        }
        return i;
      }),
    );
    this.select(id);
    return this._instances().find((i) => i.id === id) ?? null;
  }

  deleteArchived(id: string) {
    this._instances.update((list) => list.filter((i) => i.id !== id));
  }

  clearArchived() {
    this._instances.update((list) => list.filter((i) => !i.closedAt));
  }

  resetAll() {
    this._instances.set([]);
    this._activeId.set(null);
    this.searchQuery.set('');
  }

  select(id: string) {
    this._activeId.set(id);
    const inst = this._instances().find((i) => i.id === id);
    if (inst) {
      if (!hasSidebarOptions(inst.toolType)) {
        this.rightDrawerOpened.set(false);
      } else if (isSidebarOpenByDefault(inst.toolType)) {
        this.rightDrawerOpened.set(true);
      }
    }
  }

  goHome() {
    this._activeId.set(null);
    // this.rightDrawerOpened.set(false);
  }

  clearSelection() {
    this._activeId.set(null);
  }

  updateLabel(id: string, label: string) {
    this._instances.update((list) =>
      list.map((instance) => (instance.id === id ? { ...instance, label } : instance)),
    );
  }

  updateConfig(id: string, patch: Record<string, any>) {
    this._instances.update((list) =>
      list.map((i) => (i.id === id ? { ...i, config: { ...i.config, ...patch } } : i)),
    );
  }

  updateState(id: string, patch: Partial<ToolStateSnapshot>) {
    const instances = this._instances();
    const index = instances.findIndex((instance) => instance.id === id);
    if (index === -1) return;

    const instance = instances[index];
    const current = instance.state;
    const state = {
      input: { ...current.input, ...patch.input },
      output: { ...current.output, ...patch.output },
      options: { ...current.options, ...patch.options },
    };
    const unchanged = (section: keyof ToolStateSnapshot) =>
      Object.entries(patch[section] ?? {}).every(([key, value]) =>
        Object.is(current[section][key], value),
      );
    if (unchanged('input') && unchanged('output') && unchanged('options')) return;

    this._instances.update((list) =>
      list.map((item, itemIndex) => (itemIndex === index ? { ...item, state } : item)),
    );
  }

  getState(id: string): ToolStateSnapshot | undefined {
    return this._instances().find((instance) => instance.id === id)?.state;
  }

  setRightDrawer(opened: boolean): void {
    this.rightDrawerOpened.set(opened);
  }

  toggleRightDrawer(): void {
    this.rightDrawerOpened.update((v) => !v);
  }

  exportWorkspace(): string {
    return JSON.stringify(
      {
        instances: this._instances(),
        favorites: this.storage.get<string[]>('workbench.favorite-tools', []),
      },
      null,
      2,
    );
  }

  importWorkspace(raw: string) {
    const workspace = JSON.parse(raw) as { instances?: ToolInstance[]; favorites?: string[] };
    if (!Array.isArray(workspace.instances)) throw new Error('Workspace instances are invalid.');
    const migratedInstances = workspace.instances
      .map((instance) => {
        const migrated = resolveToolMigration(instance.toolType, instance.state);
        const def = findToolDefinition(migrated.toolType);
        if (!def) return null;
        return {
          ...instance,
          toolType: migrated.toolType,
          groupId: def.group.id,
          state: migrated.state ?? instance.state,
        };
      })
      .filter((instance): instance is ToolInstance => instance !== null);
    this._instances.set(migratedInstances);
    this.storage.set('workbench.favorite-tools', workspace.favorites ?? []);
    this.storage.set(STORAGE_KEY, migratedInstances, 'workspaces');
  }
}

export { ToolInstanceService as InstanceService };
