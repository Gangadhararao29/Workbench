# Workbench

Developer Workbench is a browser-based workspace for everyday software development tasks—bringing formatters, converters, generators, API utilities, and database tools into one client-side interface.

**Hosted site:** [work-bench2.web.app](https://work-bench2.web.app/)

---

## Included Tools

- **JSON:** Formatter, Path Tester, JSON → TypeScript, JSON → C#, JSON ↔ YAML, JSON ↔ CSV, and XML Formatter
- **SQL:** SQL Formatter, SQL Generator (DDL parser, SSMS grid import, CRUD, UPSERT/MERGE, batch queries), SQL → C#, and SQL Reference
- **C# / .NET:** C# → TypeScript, C# → JSON, C# Formatter, Feature Generator, and EF Migrations Helper (`dotnet ef` CLI & Package Manager Console)
- **API:** HTTP Client (timeout, cancellation, auth, form-data, cURL import), OpenAPI Viewer, JWT Inspector (decode, verify, build, compare), cURL Converter, and URL Builder (with HTTP status code reference)
- **FrontEnd:** API Client Generator (Angular, React, Vue, Fetch/Axios with OpenAPI endpoint import), JS Playground (isolated Web Worker), Base64 Codec, URL Encoder / Decoder, and HTML Escape
- **General:** GUID Generator (v4/v7, formats & inspector), Date / Time Converter, Unified Diff (Code, JSON, OpenAPI, SQL Schema), Regex Tester, Log Viewer, Hash & HMAC Generator, Cron Helper, and Random Data Generator
- **References:** Regex Pattern Library, CLI Cheatsheet, EF Core Cheatsheet, and Other Tools (curated directory of external developer utilities)

Tools open at `/tools/:toolType` with tabbed workspace instances (multi-tab where supported), cloning/renaming, recently closed tab recovery, sidebar search and favorites, theme persistence, and IndexedDB backup export/import.

---

## Requirements

- Node.js compatible with Angular 22
- npm 11 (`npm@11.17.0`)

## Commands

```bash
npm install
npm start                    # Local dev server at http://localhost:4200/
npx tsc --noEmit             # TypeScript typecheck
npm run build                # Production build in dist/
npm test -- --watch=false    # Unit tests (Vitest via Angular CLI)
npm run watch                # Continuous development build
npm run deploy               # Build and deploy to Firebase
```

---

## Documentation

- [Architecture](docs/architecture.md) — Layered design, lazy `ToolRegistry`, `ToolInstance` / `ToolState`, and IndexedDB persistence.
- [Performance](docs/performance.md) — Production bundle optimization summary (`883.11 kB` `main` JS) and editor lifecycle cleanup.
- [Security](docs/security.md) — Client-only boundaries, isolated Web Worker Script Runner, backup validation, and hardening backlog.

---

## Project Structure

- `docs/` — Architecture, performance, and security documentation
- `src/app/core/` — Shared services (`AppDataService`, `WorkspaceStorage`), tool registry/state (`core/tool/`), and pure engines (`core/engines/`)
- `src/app/shell/` — Navigation shell, `ToolSidebar`, `ToolPage` tabbed workspace, and `OptionsPanel`
- `src/app/home/` — Home dashboard, changelog, feedback, and workspace backup/options drawer
- `src/app/tools/` — Standalone tool components grouped by domain
- `src/app/shared/` — Reusable UI components (`CodeEditor`, `DiffEditor`) and browser utilities
- `public/` — Static assets and web app manifest

---

## Adding a New Tool

1. Create a standalone component under `src/app/tools/<group>/<tool-name>/` accepting the workspace instance ID:

   ```ts
   @Input({ required: true }) instanceId!: string;
   ```

   Keep transformation/parsing logic in pure engines under `src/app/core/engines/` and connect component state via `ToolState` / `InstanceService`.

2. Register the tool in [`src/app/core/tool/tool-registry.ts`](src/app/core/tool/tool-registry.ts) (inside `INITIAL_TOOLS` or with `registerTool()`):

   ```ts
   registerTool({
     type: 'my-tool',
     groupId: 'general',
     name: 'My Tool',
     label: 'My Tool',
     description: 'What the tool does.',
     defaultConfig: { exampleSetting: true },
     hasSidebarOptions: false,
     loadComponent: () => import('./tools/general/my-tool/my-tool').then((m) => m.MyToolComponent),
   });
   ```

3. *(Optional)* Add structured state defaults in [`src/app/core/tool/tool-state-defaults.ts`](src/app/core/tool/tool-state-defaults.ts) and sidebar controls in [`src/app/shell/options-panel/options-panel.html`](src/app/shell/options-panel/options-panel.html) (with `hasSidebarOptions: true` on the tool definition).

4. Add unit tests beside the engine and component, then run:

   ```bash
   npm test -- --watch=false
   ```

## License

No license has been declared for this repository yet.
