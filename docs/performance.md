# Workbench Performance Baseline & Optimization Plan

## Current Bundle Baseline (`26.12`)

Measured from the production build (`npm run build` via `@angular/build:application`) in `dist/Workbench/browser/`:

| Asset | Raw Size | Notes |
|---|---|---|
| `main-*.js` | **7.44 MB** (`7,614.2 KB`) | Eagerly bundles all 29 registered tools and engines |
| `styles-*.css` | **378.71 KB** | Angular Material + Tailwind CSS |
| Lazy/worker chunks | 96 additional JS files | Monaco language workers, Tree-sitter WASM, and split chunks |

---

## Primary Bundle Drivers

`src/app/core/tool/tool-registry.ts` currently imports all 29 tool components statically, pulling heavy parser and editor packages into `main-*.js` on initial load:

1. **Monaco Editor (`monaco-editor`)** — Editor core, syntax highlighters, and worker wiring.
2. **Tree-sitter WASM (`web-tree-sitter`, `tree-sitter-c-sharp`)** — C# AST parsing.
3. **TypeScript AST (`ts-morph`)** — C# to TypeScript / model generation.
4. **OpenAPI Parsers (`@apidevtools/swagger-parser`, `openapi3-ts`, `js-yaml`)** — Schema parsing and dereferencing.
5. **Formatters & Diffing (`prettier`, `sql-formatter`, `jsondiffpatch`, `quicktype-core`)** — Multi-language formatting and code generation.
6. **JWT / Crypto (`jose`, `jwt-decode`)** — Token decoding and verification.

---

## Optimization Targets & Strategy

| Metric | Current Baseline | Target |
|---|---|---|
| Initial JS (`main-*.js`) | 7.44 MB | **< 1.0 MB** |
| Tool component loading | Eager (static imports) | **On-demand** when opening `/tools/:toolType` |

1. **Lazy Tool Registration:** Replace eager `component: Type<any>` references in `ToolDefinition` with dynamic `loadComponent: () => import(...)` loaders resolved by `ToolPage`.
2. **Dynamic Engine Imports:** Load heavy packages (`prettier`, `ts-morph`, `@apidevtools/swagger-parser`, `quicktype-core`) inside async engine methods via dynamic `import()` instead of top-level imports.
3. **Deferred Editor & WASM Boot:** Keep Monaco workers and Tree-sitter WASM initialization deferred until a tool needing them mounts.
