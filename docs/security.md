# Workbench Security Model

## Core Boundaries

Workbench runs strictly in the browser with no custom backend:

- **Zero server-side payload processing:** JSON, SQL, C#, OpenAPI specs, scripts, and JWTs stay on the client device.
- **Network calls:** Limited to explicit user-triggered requests (e.g., HTTP Request Builder, OpenAPI URL fetch, feedback submission) and production page-view analytics.
- **Analytics (`src/app/core/google-analytics.service.ts`):** Active only in production builds when `measurementId` is configured; records stripped page paths (no query strings or fragments) and document title.
- **Local persistence:** Workspace tabs, settings, and favorites are stored locally in IndexedDB (`workbench` database via Dexie) and `localStorage` (`workbench.theme` pre-paint theme preference, external tool favorites, local feedback cache). JWT tokens, signing secrets, payload drafts, generated tokens, cURL input/generated code, EF migration connection strings/generated commands, uploaded Base64 file contents, Log Viewer input, and Terminal command parameter values/generated commands are excluded from saved tool state. EF command output targets PowerShell and quotes user-provided arguments as PowerShell literals. HTTP Client authentication fields and common credential headers/query parameters are also excluded from automatic tab-state persistence; explicitly saving a named request collection can include credentials.
- **Local file/log processing:** Base64 file imports are limited to 10 MB and kept in component memory; Log Viewer parses at most 1,000,000 characters and 10,000 lines, and debounces live parsing.
- **Command references:** Terminal commands are previewed and copied, never executed by Workbench. Parameter values remain shell input and must be reviewed for shell-specific quoting before use.

---

## Implemented Safeguards

### Script Runner Isolation (`src/app/core/engines/script-engine.ts`)
- User JavaScript executes inside a single-run `Blob` Web Worker (`new Worker(blobUrl)`) terminated immediately upon completion, timeout, error, or user cancellation.
- The worker cannot access the main DOM, `document`, cookies, or `window`, and locks down sensitive worker globals (`importScripts`, `postMessage`, `indexedDB`, `caches`, `Worker`, `SharedWorker`, `BroadcastChannel`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `localStorage`, `sessionStorage`) both via non-configurable `self` property shadowing and function-parameter shadowing (including when evaluating Object-mode inputs).
- `fetch()` inside the worker is wrapped to allow only absolute `http:` / `https:` URLs, force `credentials: 'omit'`, and block requests to Workbench's own origin; cross-origin requests remain subject to browser CORS and mixed-content policies.
- Execution enforces a configurable hard timeout (2s–30s in the UI, 5s default, clamped 10ms–120s in `runScript`), manual cancellation via `AbortSignal` + `worker.terminate()`, uncaught worker `error` / `unhandledrejection` capture, structured-clone fallback formatting, and output caps (200 log lines / 128 KB).
- Note on worker origin: because `Blob` workers inherit the host page's origin, Workbench restricts same-origin `fetch` and removes storage/messaging APIs inside the worker; adding strict `Content-Security-Policy` headers in `firebase.json` remains tracked in the hardening backlog below.

### Regex Tester Evaluation (`src/app/core/engines/regex-engine.worker.ts`)
- User-supplied regular expressions run in a disposable Web Worker, so catastrophic backtracking cannot block the application UI.
- Each live evaluation is debounced and the worker is terminated after one second, when superseded by newer input, or when the tool is destroyed.

### Backup Validation & Prototype-Pollution Guards (`src/app/core/app-data.service.ts`, `src/app/core/workspace-storage.ts`)
- Workspace backup imports enforce a `25 MB` size limit (`MAX_BACKUP_BYTES`), parse strictly with `JSON.parse`, validate schema structure (`indexeddb-v1` or legacy workspace format), and normalize tool instances against registered tool definitions.
- `WorkspaceStorage` and `AppDataService` strip dangerous keys (`__proto__`, `constructor`, `prototype`) recursively before persisting or hydrating state.

### JWT Inspection & OpenAPI Parsing
- JWT header/payload decoding (`jwt-decode`) and HMAC verification (`HS256`, `HS384`, `HS512` via native Web Crypto `crypto.subtle`) execute strictly in browser memory and explicitly reject `alg: "none"` tokens during verification.
- OpenAPI 3.x / Swagger 2.0 parsing uses `js-yaml` / `JSON.parse` with explicit cycle-safe `$ref` depth/visited-set guards, own-property-only JSON Pointer traversal, and prototype-safe sample/schema objects (the unused `@apidevtools/swagger-parser` dependency was removed).

### CSV Spreadsheet Export
- JSON-to-CSV export escapes formula-like string values and headers by default to reduce spreadsheet formula injection risk. Users can explicitly disable this option for trusted data; numeric JSON values remain numeric text.

### Generated API Client Code
- API endpoint strings are emitted as escaped TypeScript literals, route-template segments are escaped, path parameter names are normalized to valid non-keyword identifiers, and endpoint text is sanitized before inclusion in generated documentation comments.

---

## Remaining Hardening Backlog

- [ ] **Content Security Policy (CSP):** Add strict `script-src`, `worker-src`, `frame-src`, and `object-src` headers in `firebase.json` (verifying compatibility with Monaco workers, Tree-sitter WASM, and Blob script workers).
- [ ] **Template & HTML Binding Review:** Periodically audit any dynamic HTML/Markdown rendering paths for XSS safety.
