# Workbench

Developer Workbench is a browser-based workspace for everyday software development tasks—bringing formatters, converters, generators, API utilities, and database tools into one client-side interface.

**Hosted site:** [work-bench2.web.app](https://work-bench2.web.app/)

---

## Included Tools

- **JSON:** Formatter, Diff, JSONPath tester, JSON to TypeScript, JSON to C#, and JSON to YAML
- **.NET / C#:** C# to TypeScript, C# to JSON, C# Formatter, and Feature generator
- **EF Core:** Entity configuration (Fluent API & annotations) and migration command builder (`dotnet ef` CLI & Package Manager Console)
- **SQL:** Formatter, SQL to C#, SQL generator (DDL parser, SSMS grid import, CRUD, UPSERT/MERGE, batch queries), Search, and Query builder
- **API:** OpenAPI inspector, HTTP request builder, JWT inspector, and cURL converter
- **Frontend:** API client generator (Angular, React, Vue, Fetch/Axios)
- **General:** GUID generator (v4/v7/Nil/Max & inspector), Timestamp converter, Regex tester, Script runner, Terminal snippets, and Log viewer
- **Other tools:** Curated directory of 54 external developer utilities across generators, converters, image tools, validation, and design

Tools open at `/tools/:toolType` with multiple tabbed instances per tool, cloning/renaming, recently closed tab recovery, sidebar search and favorites, light/dark theme persistence, and IndexedDB backup export/import.

---

## Requirements

- Node.js compatible with Angular 22
- npm 11 (`npm@11.17.0`)

## Commands

```bash
npm install
npm start                    # Local dev server at http://localhost:4200/
npm run build                # Production build in dist/
npm test -- --watch=false    # Unit tests (Vitest via Angular CLI)
npm run watch                # Continuous development build
npm run deploy               # Build and deploy to Firebase
```

---

## Documentation

- [Architecture](docs/architecture.md) — Layered design, `ToolRegistry`, `ToolInstance` / `ToolState`, and IndexedDB persistence.
- [Performance](docs/performance.md) — Production bundle baseline (`7.44 MB` initial JS) and lazy-loading targets.
- [Security](docs/security.md) — Client-only boundaries, sandboxed Script Runner iframe, backup validation, and hardening backlog.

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
     component: MyToolComponent,
   });
   ```

3. *(Optional)* Add structured state defaults in [`src/app/core/tool/tool-state-defaults.ts`](src/app/core/tool/tool-state-defaults.ts) and sidebar controls in [`src/app/shell/options-panel/options-panel.html`](src/app/shell/options-panel/options-panel.html) (with `hasSidebarOptions: true` on the tool definition).

4. Add unit tests beside the engine and component, then run:

   ```bash
   npm test -- --watch=false
   ```

## License

No license has been declared for this repository yet.
