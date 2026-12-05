# Workbench Performance & Optimization Summary

## Initial vs. Optimized Production Bundle (`26.12`)

Measured from the production build (`npm run build` via `@angular/build:application`) in `dist/Workbench`:

| Metric | Initial Baseline | Current Build |
|---|---|---|
| `main-*.js` (raw / transfer) | `7.44 MB` (`7,614.2 KB`) | **883.11 kB** (`185.39 kB` transfer) |
| Total initial bundle | — | **1.53 MB** (`363.29 kB` transfer) |
| Initial JS target (`< 1.0 MB`) | Not met | **Met** (`883.11 kB < 1.0 MB`) |
| Tool component loading | Eager static imports | **On-demand** via `loadComponent` |

---

## Implemented Optimizations

1. **Lazy Tool Registration (`src/app/core/tool/tool-registry.ts`):** All tool components load via `loadComponent: () => import(...)` when opening `/tools/:toolType`.
2. **Active-Instance Mounting (`src/app/shell/tool-page/`):** `ToolPage` mounts only `selectedInstance()` (keyed by `inst.id`), preventing hidden inactive tabs from keeping Monaco editors, ResizeObservers, and reactive effects mounted simultaneously.
3. **Monaco Model & Timer Disposal (`src/app/shared/code-editor/`, `src/app/shared/diff-editor/`):** `CodeEditor` and `DiffEditor` dispose `ITextModel` instances, subscriptions, observers, and layout timers on destroy.
4. **On-Demand Heavy Libraries (`typescript-formatter.ts`, `quicktype-helper.ts`, `feedback.service.ts`):** `prettier/standalone` (+ TypeScript/estree plugins), `quicktype-core`, and Firebase (`firebase/app`, `firebase/firestore`) load via dynamic `import()` only when invoked.
5. **Removed Unused Heavy Packages:** Removed unused `@apidevtools/swagger-parser`, `jose`, and `ts-morph` dependencies from `package.json`; OpenAPI parsing and cycle-safe `$ref` resolution use `js-yaml` and the in-repo engine in `openapi-engine.ts`.
6. **Responsive Worker Execution:** Web Workers offload large JSON formatting (`json-engine.ts`) and isolated script execution (`script-engine.ts`), while `OpenApiInspector` uses bounded search + 40-item pagination and `ToolState.connect` replaces expensive `ngDoCheck` cloning.
