# Workbench Architecture

Workbench is a client-side Angular 22 developer workspace (`26.12`). All parsing, formatting, generation, and state persistence run in the browser without a custom backend.

---

## High-Level Layers

```text
Angular Shell (src/app/app.ts, src/app/shell/)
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

- **Lazy loading & mounting:** `INITIAL_TOOLS` registers all built-in tools across 8 groups via dynamic `loadComponent: () => import(...)` loaders resolved by `ToolPage`.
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

- `ToolInstanceService` (`InstanceService`) manages active, scoped, and archived tabs (up to 50 closed tabs) using Angular signals.
- `ToolState` merges persisted instance state with defaults from `defaultToolStateFor()` (`src/app/core/tool/tool-state-defaults.ts`).

---

## Separation of Concerns

1. **Engines (`src/app/core/engines/`)** — Pure TypeScript transformation, parsing, and formatting modules tested independently of Angular UI.
2. **Tools (`src/app/tools/<group>/<tool>/`)** — Standalone presentation components accepting `@Input({ required: true }) instanceId!: string`, connecting UI signals and shared editors (`src/app/shared/`) to `ToolState`.
3. **Shell (`src/app/shell/`)** — Navigation toolbar, `ToolSidebar`, `ToolPage` tab workspace, and `OptionsPanel`.
4. **Persistence (`src/app/core/workspace-storage.ts`, `src/app/core/app-data.service.ts`)** — `WorkspaceStorage` persists `settings` and `workspaces` tables in IndexedDB via Dexie (with in-memory fallback); `AppDataService` handles favorites, theme state (`workbench.theme` in `localStorage` for pre-paint theme boot in `src/index.html`), recently closed tabs, and full backup export/import.
