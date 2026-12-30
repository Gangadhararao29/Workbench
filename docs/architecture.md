# Workbench Architecture

Workbench is a client-side Angular 22 developer workspace (`26.12`). All parsing, formatting, generation, and state persistence run in the browser without a custom backend.

---

## High-Level Layers

```text
Angular Shell (src/app/app.ts, src/app/shell/)
├── CommandPalette (src/app/shell/command-palette/) — Ctrl/Cmd+K quick jump
├── ToolSidebar & Home Dashboard (src/app/shell/tool-sidebar/, src/app/home/)
├── ToolPage (src/app/shell/tool-page/) -> NgComponentOutlet
│   └── Tool Components (src/app/tools/<group>/<tool>/)
├── OptionsPanel & HomeOptionsPanel (src/app/shell/options-panel/, src/app/home/home-options-panel/)
└── Core Services & Engines (src/app/core/)
    ├── ToolRegistry & ToolState (src/app/core/tool/)
    ├── Pure Engines (src/app/core/engines/)
    └── WorkspaceStorage & AppDataService -> IndexedDB (Dexie)
```

---

## Core Abstractions

### `ToolDefinition` (`src/app/core/tool/tool-registry.ts`)

Tools register declaratively with `registerTool()` instead of wiring route switches across shell components:

```ts
export interface ToolDefinition<TConfig = Record<string, any>> {
  type: string;
  name: string;
  label: string;
  description: string;
  groupId: string;
  icon?: string;
  keywords?: string[];
  defaultConfig?: TConfig;
  hasSidebarOptions?: boolean;
  defaultSidebarOpen?: boolean;
  supportsMultipleTabs?: boolean;
  loadComponent: () => Promise<Type<any>>;
  component?: Type<any>;
}
```

- **Lazy loading & mounting:** `INITIAL_TOOLS` registers all built-in tools across 7 groups via dynamic `loadComponent: () => import(...)` loaders resolved by `ToolPage`.
- **Single active instance mount:** `ToolPage` mounts only the currently active `selectedInstance()` (keyed by `inst.id` so switching tabs disposes inactive Monaco editors/models and re-initializes `ToolState`), while `ToolInstanceService` keeps all tab snapshots persisted in IndexedDB.

### `ToolInstance` & `ToolState` (`src/app/core/tool/`)

Each open or recently closed workspace tab is stored as a `ToolInstance`:

```ts
export interface ToolInstance<TConfig = Record<string, any>> {
  id: string;
  toolType: string;
  label: string;
  groupId: string;
  config: TConfig;
  state: ToolStateSnapshot; // { input, output, options }
  version?: number;
  createdAt?: number;
  closedAt?: number;
}
```

- `ToolInstanceService` (`InstanceService`) manages active, scoped, and archived tabs (up to 50 closed tabs, sorted newest-closed first) using Angular signals. Opening a tool from the sidebar reuses an existing open instance when present instead of duplicating tabs.
- `ToolState` merges persisted instance state with defaults from `defaultToolStateFor()` (`src/app/core/tool/tool-state-defaults.ts`, with shared sample fixtures in `src/app/core/tool/tool-default-samples.ts`).

---

## Separation of Concerns

1. **Engines (`src/app/core/engines/`)** — Pure TypeScript transformation, parsing, and formatting modules tested independently of Angular UI.
2. **Tools (`src/app/tools/<group>/<tool>/`)** — Standalone presentation components accepting `@Input({ required: true }) instanceId!: string`, connecting UI signals and shared editors (`src/app/shared/`) to `ToolState`.
3. **Shell & Home (`src/app/shell/`, `src/app/home/`)** — Navigation toolbar, `CommandPalette` (unified quick jump across favorites, recent tools, catalog, and actions), `ToolSidebar` (with optional `showSearch` input, hidden by default in favor of the palette), `ToolPage` tab workspace, `OptionsPanel`, and the Home dashboard (`Available Tools`, `History`, `Changelog`, `Feedback`). The Home **History** tab displays open tabs (sorted newest-opened first), recently used tools (deduplicated against open tabs), and recently closed tabs.
4. **Persistence (`src/app/core/workspace-storage.ts`, `src/app/core/app-data.service.ts`)** — `WorkspaceStorage` persists `settings` and `workspaces` tables in IndexedDB via Dexie (with in-memory fallback); `AppDataService` handles favorites, theme state (`workbench.theme` in `localStorage` for pre-paint theme boot in `src/index.html`), seasonal themes, recently used tools (`workbench.recent-tools` in `localStorage`, capped at 6 and cleared by both preference and app data resets), recently closed tabs, and full backup export/import.
