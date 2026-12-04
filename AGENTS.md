# AGENTS.md

Angular client for the Workbench developer utilities app. Treat this directory as the repository root unless explicitly instructed otherwise.

## Quick Start

- Install dependencies: `npm install`
- Start dev server: `npm start`
- Production build: `npm run build`
- Run tests: `npm test -- --watch=false`

## Key References

- Overview and contributor guide: [README.md](README.md)
- Architecture and state layers: [docs/architecture.md](docs/architecture.md)
- Bundle baseline and optimization targets: [docs/performance.md](docs/performance.md)
- Client-only security model: [docs/security.md](docs/security.md)

## Architecture Conventions

- **Declarative registry:** Tools are registered in [src/app/core/tool/tool-registry.ts](src/app/core/tool/tool-registry.ts) and rendered dynamically by `ToolPage`—avoid adding switch statements in shell components.
- **Engine separation:** Pure parsing, formatting, conversion, and generation logic belongs in [src/app/core/engines](src/app/core/engines), free of Angular UI dependencies.
- **Tool components:** Keep components under [src/app/tools](src/app/tools) focused on UI interaction and wiring to `ToolState` / `InstanceService` ([src/app/core/tool](src/app/core/tool)).
- **Browser-only execution:** All processing and persistence (`WorkspaceStorage` via IndexedDB/Dexie and `AppDataService`) stay client-side—never assume a custom backend.

## Adding or Changing a Tool

1. Place the standalone component under [src/app/tools](src/app/tools) in the matching domain folder.
2. Register metadata and component in [src/app/core/tool/tool-registry.ts](src/app/core/tool/tool-registry.ts) (and `ToolState` defaults in [src/app/core/tool/tool-state-defaults.ts](src/app/core/tool/tool-state-defaults.ts) if applicable).
3. If the tool exposes right-drawer options, set `hasSidebarOptions: true` on its definition and add controls in [src/app/shell/options-panel](src/app/shell/options-panel).
4. Reuse existing engines and shared components (`CodeEditor`, `DiffEditor`, `browser-utils`) before introducing new helpers.
5. Add unit tests beside the engine/component and run `npm test -- --watch=false`.
