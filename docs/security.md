# Workbench Security Model

## Core Boundaries

Workbench runs strictly in the browser with no custom backend:

- **Zero server-side payload processing:** JSON, SQL, C#, OpenAPI specs, scripts, and JWTs stay on the client device.
- **Network calls:** Limited to explicit user-triggered requests (e.g., HTTP Request Builder, OpenAPI URL fetch, feedback submission) and production page-view analytics.
- **Analytics (`src/app/core/google-analytics.service.ts`):** Active only in production builds when `measurementId` is configured; records stripped page paths (no query strings or fragments) and document title.
- **Local persistence:** Workspace tabs, settings, and favorites are stored locally in IndexedDB (`workbench` database via Dexie) and `localStorage` (`workbench.theme` pre-paint theme preference, external tool favorites, local feedback cache).

---

## Implemented Safeguards

### Script Runner Isolation (`src/app/core/engines/script-engine.ts`)
- User JavaScript executes inside an isolated `<iframe sandbox="allow-scripts">` created per run (`srcdoc`, hidden, no `allow-same-origin`).
- The sandboxed frame runs with an opaque `'null'` origin, cannot access the parent DOM, `localStorage`, or IndexedDB, communicates only via validated `postMessage` payloads, and enforces an execution timeout (default 30s).

### Backup Validation & Prototype-Pollution Guards (`src/app/core/app-data.service.ts`, `src/app/core/workspace-storage.ts`)
- Workspace backup imports enforce a `25 MB` size limit (`MAX_BACKUP_BYTES`), parse strictly with `JSON.parse`, validate schema structure (`indexeddb-v1` or legacy workspace format), and normalize tool instances against registered tool definitions.
- `WorkspaceStorage` and `AppDataService` strip dangerous keys (`__proto__`, `constructor`, `prototype`) recursively before persisting or hydrating state.

### JWT Inspection
- JWT header/payload decoding and signature checks via `jwt-decode` and `jose` execute entirely in browser memory.

---

## Remaining Hardening Backlog

- [ ] **Content Security Policy (CSP):** Add strict `script-src`, `worker-src`, `frame-src`, and `object-src` headers in `firebase.json` (verifying compatibility with Monaco workers, Tree-sitter WASM, and `srcdoc` script sandboxing).
- [ ] **OpenAPI Parser Eval Warnings:** Audit `@apidevtools/swagger-parser` dependencies for bundler `eval` warnings and isolate or replace if needed.
- [ ] **Template & HTML Binding Review:** Periodically audit any dynamic HTML/Markdown rendering paths for XSS safety.
