# Workbench

Workbench is a client-side collection of developer utilities for formatting, converting, generating, and inspecting common software artifacts. Data processing and workspace persistence run in the browser.

---

## Included Tools

- **JSON and data:** JSON formatter and path tester, JSON converters (TypeScript, C#, YAML, CSV, SQL), XML formatter, and unified diff
- **SQL and .NET:** SQL formatter, query and schema tools, SQL converters, C# formatter and converters, feature generator, and EF migration helper
- **API and frontend:** HTTP client, OpenAPI viewer, JWT inspector, cURL converter, URL builder, API client generator, JavaScript playground, and encoding utilities
- **General:** GUID, date/time, regex, log, hash/HMAC, cron, and random-data tools
- **References:** Regex patterns, CLI and EF Core cheatsheets, HTTP status codes, and curated external tools

Tools are available at `/tools/:toolType`. The workspace supports tabs (reusing existing open tabs when selected from the sidebar), cloning and renaming instances, a **Command Palette** (`Ctrl+K` / `Cmd+K`) for unified search and quick jumps, a Home **History** tab (open tabs, recently used tools, and recently closed tabs), favorites, theme and seasonal theme persistence, and IndexedDB backup export/import.

---

## Requirements

- Node.js 24
- npm 11 (`npm@11.17.0`)

## Commands

```bash
npm install
npm start                 # Local dev server at http://localhost:4200/
npm test -- --watch=false # Unit tests
npx tsc --noEmit          # TypeScript typecheck
npm run build             # Production build in dist/
npm run deploy            # Build and deploy Firebase Hosting only
npm run watch             # Continuous development build
```

## Continuous deployment

GitHub Actions runs a continuous deployment pipeline on pushes to `master`. The pipeline runs the unit tests and production build, then deploys **Firebase Hosting and Firestore rules**.

To enable deployment, add a GitHub Actions repository secret named `FIREBASE_SERVICE_ACCOUNT` containing a Firebase service account JSON key with permission to deploy Firebase Hosting and Firestore rules to the `work-bench2` project.

---

## Documentation

- [Architecture](docs/architecture.md) — Layered design, lazy `ToolRegistry`, `ToolInstance` / `ToolState`, and IndexedDB persistence.
- [Performance](docs/performance.md) — Production bundle optimization summary (`883.11 kB` `main` JS) and editor lifecycle cleanup.
- [Security](docs/security.md) — Client-only boundaries, isolated Web Worker Script Runner, backup validation, and hardening backlog.

---

## Project Structure

- `docs/` — Architecture, performance, and security documentation
- `src/app/core/` — Shared services (`AppDataService`, `WorkspaceStorage`), tool registry/state (`core/tool/`), and pure engines (`core/engines/`)
- `src/app/shell/` — Navigation shell, `CommandPalette`, `ToolSidebar`, `ToolPage` tabbed workspace, `ThemePicker`, and `OptionsPanel`
- `src/app/home/` — Home dashboard (Available Tools, History, Changelog, Feedback) and `HomeOptionsPanel` workspace options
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
