# App-wide UI, MD3, and Bug-Fix Plan

## Executive summary

Workbench already uses Angular Material's M3 theme API; the migration is incomplete rather than still based on the old MD2 Sass API. This patch aligns light/dark typography and density, adds shared M3-aligned tokens, and consolidates high-reuse action, tab, header, mode-toggle, conversion-bar, and JSON editor-pane patterns. Remaining gaps include the rest of the component stylesheet inventory, semantic color review, and app-wide accessibility treatment.

This audit covers the global theme setup, shared styling, shell navigation, home dashboard, the References tools, and relevant component templates. It is a first-pass UI and app-shell audit, not a claim that every tool's domain behavior, every external destination, or every browser/device combination has been exhaustively tested. The phases below make that remaining coverage explicit.

## Shared code cleanup included in this patch

- Clipboard access is centralized in `src/app/shared/browser-utils.ts`; it uses the Clipboard API with a legacy fallback and reports copied state only after a successful write. Shared feedback timers are reset when users copy repeatedly, avoiding premature dismissal.
- GUID Generator, OpenAPI Inspector, Timestamp Converter, and URL Builder / Other Tools now reuse that shared behavior instead of maintaining separate clipboard paths.
- Text and binary downloads share one helper, and temporary object URLs are revoked after the browser handles the click rather than immediately.
- This is a targeted cross-cutting cleanup of confirmed repeated browser utilities, not a complete audit of every tool's domain algorithms. Further domain-level optimization should be driven by demonstrated duplication or failing edge-case tests.

## References section cleanup included in this patch

- **Regex Pattern Library:** added accessible category and VS Code filters, result counts, no-result reset, non-match examples, and copy-status announcements. The tests validate that each published sample matches its regex and each negative sample does not.
- **CLI Cheatsheet:** clarified that commands are previews, not execution; added correct tab-panel relationships and failure-aware copy announcements; modernized common Git command examples and marked forced npm audit repair as advanced.
- **EF Core Cheatsheet:** corrected `FindAsync` to avoid C# 12-only collection-expression syntax, removed a C# 11 raw-string requirement from an EF Core 7 example, and improved filter state, result counts, keyboard focus, and copy announcements.
- **Other Tools:** clarified third-party data/privacy considerations, improved category/search semantics, hardened favorite loading, preserved favorites across updated URLs, and refreshed selected stale external links.

## Styling consolidation objective

The goal is one coherent design system, not one giant stylesheet or a blanket deletion of component CSS. Shared visual rules should have one canonical implementation; tool-specific behavior and deliberate visual distinctions should stay local.

The initial inventory found 45 component CSS files, including 34 tool stylesheets. Existing shared infrastructure is in `src/material-theme.scss`, `src/styles.css`, and `src/styles/tool-common.css`; `tool-common.css` already provides adaptive tab tokens and a shared `.tool-surface-inner` layout. A targeted search also found repeated pattern families across files: `.action-btn` in multiple API/JSON tools, `.tab-btn` in JWT/OpenAPI/SQL tools, and `.panel-header` / `.section-header` definitions in different panels and tools. These are candidates for comparison and consolidation, not proof that every matching class is visually identical.

Use the existing Angular Material M3 theme and Tailwind setup deliberately:

- `src/material-theme.scss`: Material M3 configuration and globally shared semantic/color tokens.
- `src/styles/tool-common.css`: reusable Workbench component patterns that need CSS behavior or a stable semantic class.
- `src/styles.css`: true global rules and narrowly scoped third-party/editor compatibility fixes.
- Tailwind utilities: simple one-off structural layout in templates (flex, grid, alignment, gap); do not create a parallel `d-flex` utility system.
- Component stylesheets: genuinely tool-specific layout, editor sizing, diagrams, and domain visualizations. Remove duplicated shared rules only after checking template usage and computed states.

Avoid styling the same concern through competing Tailwind classes, global CSS, Material overrides, and component CSS. For repeated compound UI, use one semantic shared class or a shared component; for simple layout, use one agreed utility approach.

## Agent-ready handoff

The following inventory is the starting map; an implementation agent should not spend a separate task re-discovering the app architecture. Inspect only the listed template/style pair and its focused tests when changing a slice, since the template determines which visual states and semantics must be preserved.

### Style ownership files

- Theme tokens and Angular Material M3 configuration: `src/material-theme.scss`.
- Global imports, browser defaults, and Monaco-specific exceptions: `src/styles.css`.
- Reusable tool patterns and tokens: `src/styles/tool-common.css`.
- Shell stylesheet: `src/app/app.css`.

### Complete component stylesheet inventory

- Home: `src/app/home/home.css`, `src/app/home/changelog/changelog.css`, `src/app/home/feedback/feedback.css`, `src/app/home/home-options-panel/home-options-panel.css`.
- Shell: `src/app/shell/options-panel/options-panel.css`, `src/app/shell/tool-page/tool-page.css`, `src/app/shell/tool-sidebar/tool-sidebar.css`.
- Shared: `src/app/shared/code-editor/code-editor.css`, `src/app/shared/diff-editor/diff-editor.css`, `src/app/shared/generated-files-explorer/generated-files-explorer.css`. The code editor and diff editor templates are inline in their components; the generated-files explorer has a separate HTML template.
- API: `src/app/tools/api/curl-converter/curl-converter.css`, `src/app/tools/api/http-request-builder/http-request-builder.css`, `src/app/tools/api/jwt-inspector/jwt-inspector.css`, `src/app/tools/api/openapi-inspector/openapi-inspector.css`, `src/app/tools/api/url-builder/url-builder.css`.
- .NET: `src/app/tools/dotnet/csharp-formatter/csharp-formatter.css`, `src/app/tools/dotnet/csharp-to-json/csharp-to-json.css`, `src/app/tools/dotnet/csharp-to-typescript/csharp-to-typescript.css`, `src/app/tools/dotnet/feature-generator/feature-generator.css`.
- EF: `src/app/tools/ef/ef-cheatsheet/ef-cheatsheet.css`, `src/app/tools/ef/ef-migrations/ef-migrations.css`.
- Frontend: `src/app/tools/frontend/api-generator/api-generator.css`.
- General: `src/app/tools/general/guid-generator/guid-generator.css`, `src/app/tools/general/log-viewer/log-viewer.css`, `src/app/tools/general/random-data-generator/random-data-generator.css`, `src/app/tools/general/regex-tester/regex-tester.css`, `src/app/tools/general/script-runner/script-runner.css`, `src/app/tools/general/terminal/terminal.css`, `src/app/tools/general/timestamp-converter/timestamp-converter.css`, `src/app/tools/general/unified-diff/unified-diff.css`.
- JSON: `src/app/tools/json/json-diff/json-diff.css`, `src/app/tools/json/json-formatter/json-formatter.css`, `src/app/tools/json/json-path/json-path.css`, `src/app/tools/json/json-to-csharp/json-to-csharp.css`, `src/app/tools/json/json-to-csv/json-to-csv.css`, `src/app/tools/json/json-to-typescript/json-to-typescript.css`, `src/app/tools/json/json-to-yaml/json-to-yaml.css`, `src/app/tools/json/xml-formatter/xml-formatter.css`.
- Other: `src/app/tools/other/other-tools/other-tools.css`.
- SQL: `src/app/tools/sql/sql-formatter/sql-formatter.css`, `src/app/tools/sql/sql-generator/sql-generator.css`, `src/app/tools/sql/sql-query-builder/sql-query-builder.css`, `src/app/tools/sql/sql-search/sql-search.css`, `src/app/tools/sql/sql-to-csharp/sql-to-csharp.css`.

Tool component templates are co-located using the same basename and `.html` extension unless the component uses an inline template. Home and shell templates are in the matching folders (`home.html`, `changelog.html`, `feedback.html`, `home-options-panel.html`, `options-panel.html`, `tool-page.html`, `tool-sidebar.html`, and `app.html`).

### Known duplicate-pattern clusters to start with

These are confirmed selector families found in multiple files; compare declarations/states before consolidating them.

- **Centralized in this patch — action controls:** `.action-btn` base/interaction styles now live in `tool-common.css`; duplicate definitions were removed from API cURL Converter, API HTTP Request Builder, JSON XML Formatter, JSON to YAML, JSON to CSV, and Other Tools. The CSV upload control now remains keyboard-focusable and exposes a visible focus ring.
- **Centralized in this patch — tabs:** `.tab-btn` now has one shared definition for API JWT Inspector, API OpenAPI Inspector, SQL Generator, and General GUID Generator. Home, timestamp, and tool-instance selected states use the shared adaptive tab tokens. OpenAPI tab buttons now bind the active class to their selected tab state.
- **Centralized in this patch — headers/layout:** panel/section/pane header layout, conversion control bars, quick action groups, editor pane titles/actions/stats, drawer header/title styles, wide tool surfaces, and the JSON formatter editor grid/wrapper have shared definitions. Tool-specific title content, spacing, and editor sizing remain local where they differ.
- **Still to audit:** other classes such as `.btn-action`, `.nav-tab-btn`, `.guid-action-btn`, `.ticker-action-btn`, cards, forms, and tool-specific action rows. Apply the same compare-before-consolidate rule; do not assume same-name selectors are visually or behaviorally equivalent.
- **Shared base already present:** `.tool-surface-inner` and adaptive tab tokens live in `tool-common.css`; extend them only when audited markup shares the same behavior.

### Execution order for an implementation agent

1. **Foundation slice — started here:** shared spacing, control, radius, typography, focus, and motion tokens are in `material-theme.scss`; shared CSS ownership is in `tool-common.css`. Continue defining only tokens used by migrated patterns.
2. **Action-button slice — completed for the confirmed `.action-btn` cluster:** review filled/tonal/outlined/text/destructive/icon patterns still using different classes, then migrate those deliberately.
3. **Tabs/header/layout slice — first pass completed:** `.tab-btn`, selected-state tokens, header rows, conversion controls, and editor-pane metadata are shared. Continue through remaining tool-specific tabs, headers, and action rows after comparing their meaning and responsive behavior.
4. **Pilot slice — still required:** compare a simple formatter, API tool, multi-tab tool, and editor/split-pane tool in both themes and all interaction states before treating shared patterns as stable.
5. **Domain slices — still required:** apply stable patterns in order: shell/home/shared, JSON, SQL, API, .NET/EF, Frontend, General, Other/References. The References tools now have a first UI/content pass; external destinations and domain-specific edge cases still need a broader review. Keep each slice limited to a domain and list intentional local exceptions.
6. **Verification slice:** the production build passes. The original styling-focused suites passed (31 tests); the shared code cleanup's five focused suites passed (24 tests); the latest References/shared-utility suites pass (27 tests). The latest full-suite run passes 536 of 540 tests; the remaining failures are the Home Options Panel heading-order assertion, an App route-reuse drawer-state assertion, and JSON Diff / Unified Diff whitespace-option expectations. None are in the four References tools; recheck them separately as the remaining styling slices are implemented. Check keyboard, focus-visible, selected, disabled, loading, error, and dark-mode states.

**Rules for every slice:** update template and CSS together; delete only declarations proven redundant; do not replace tool-specific editor/layout behavior; do not add another utility framework or one-off `d-flex` system; do not move all styles into a monolithic global file; keep shared selectors namespaced; record each retained exception with its reason.

**Done means:** shared patterns have one source of truth; all listed uses are migrated or explicitly excepted; behavior and accessibility are preserved; theme and viewport screenshots show no regressions; CSS output is compared with baseline; targeted and full tests/build results are recorded.

## Findings

### Theme and visual consistency

1. **M3 configuration differed between light and dark modes — fixed in this change.** Both theme declarations now specify the same typography and density settings while retaining their color schemes. The current theme API is already M3; do not reintroduce MD2 APIs.
2. **Semantic colors still need a contrast and consistency pass — high priority.** Success, warning, info, HTTP method, parameter, and regex-highlight colors are manually defined. Dark parameter backgrounds now have explicit dark values; audit the remaining semantic pairs and check contrast in both schemes.
3. **Component styling is duplicated and inconsistent — partially addressed in this patch.** Shared action buttons, tabs, panel/section/pane headers, conversion controls, and editor-pane metadata are now centralized for the confirmed clusters. The remaining component stylesheet inventory still needs to be migrated in reviewable slices.
4. **Focus indicators vary — medium priority.** Some shared controls use `:focus-visible`, while the sidebar search uses `:focus`. Standardize a high-contrast `:focus-visible` treatment for native and custom controls.
5. **Several compact controls are undersized — medium priority.** The sidebar search, workspace tabs, and tab-close controls are below comfortable touch-target sizing. Increase hit areas on touch layouts while retaining compact desktop density.
6. **Contrast has not been systematically measured — medium priority.** Validate muted text, translucent states, and status/method badges against WCAG contrast targets in light and dark modes.

### Navigation, accessibility, and content

7. **No persistent bottom navigation — intentional product decision.** Workbench is desktop- and power-user-focused; retain the existing toolbar and drawers instead of adding a bottom bar. Revisit only if mobile usage becomes a product priority.
8. **Sidebar tool rows are click-only containers.** The clickable row is a `div` without keyboard activation semantics. Replace the row activation with a real button (keeping the favorite control as a sibling) and test keyboard operation.
9. **Workspace tabs lack an explicit tablist container.** Tool instance tabs expose `role="tab"` but their wrapper does not declare `role="tablist"`. Add the relationship and verify arrow-key selection and focus behavior.
10. **The home contribution link targeted a different repository path — fixed in this change.** It now points to `Gangadhararao29/Workbench`, matching the active repository.

## Implementation plan

### Phase 1 — Inventory and baseline

- Inventory all 45 component stylesheets and their templates; record component, domain, selector families, responsive rules, theme-sensitive values, and whether the style is shared or genuinely tool-specific.
- Compare repeated declarations by computed behavior, not class name alone. Capture default, hover, active/selected, focus-visible, disabled, loading, error, and narrow-screen states for action buttons, tabs, headers, form rows, badges, empty states, and cards.
- Map ownership and imports for `material-theme.scss`, `styles.css`, `tool-common.css`, Material component styles, Tailwind utilities, and each component stylesheet. Flag rules that style the same concern in more than one layer.
- Run the production build and unit suite; record pre-existing failures, initial CSS bundle size, and representative screenshots separately from later regressions.
- Review the desktop-first shell at desktop, tablet, and phone widths in both themes; include keyboard-only navigation and reduced-motion checks.

**Exit criteria:** a complete stylesheet/template inventory exists; duplicate candidates are classified as true duplicates, intentional variants, or tool-specific; baseline tests/build/visual references are recorded.

### Phase 2 — Agree on design tokens and CSS ownership

- Keep `mat.theme(...)` and M3 palettes; verify no MD2-only APIs remain. Keep light/dark typography and density aligned.
- Define paired semantic light/dark tokens for success, warning, info, HTTP methods, parameter locations, and regex highlights, and measure foreground/background contrast.
- Define a compact shared scale for typography roles, spacing, control heights, radii, borders, focus rings, elevation, and motion. Prefer Material system tokens for Material roles and Workbench tokens for app-specific semantics.
- Document when to use Material components, Tailwind structural utilities, shared Workbench classes, and local component CSS. Do not introduce global element selectors or duplicate Tailwind-like helpers.
- Establish namespaced shared patterns (for example `wb-action`, `wb-tabs`, `wb-panel-header`) only for patterns proven to recur. Preserve domain-specific modifier variants rather than adding many near-identical base classes.

**Exit criteria:** each style concern has one documented owner; token names/scales and shared-pattern API are agreed before mass migration.

### Phase 3 — Standardize the high-reuse patterns

- **Action buttons:** map primary generate/format/convert actions, secondary actions, tonal/outlined actions, destructive actions, and icon-only actions to consistent Material button variants or one shared Workbench pattern. Align height, padding, icon gap/size, typography, radius, hover/pressed/focus/disabled states, loading behavior, and responsive wrapping. Retain labels and distinguish primary actions from toolbar controls.
- **Tabs and segmented controls:** distinguish true navigation tabs from mode selectors. Give true tabs consistent active indicator, spacing, focus, and keyboard/ARIA behavior; style mode selectors as a separate segmented-control pattern rather than falsely using tab semantics.
- **Headers:** standardize page/tool headers, panel headers, and section headers with consistent title/subtitle hierarchy and optional trailing actions. Use one agreed flex/grid layout pattern, alignment, gap, wrapping, and collapse rules instead of one-off flex declarations or ad-hoc `d-flex`-style utilities in each tool.
- **Common layouts:** align tool surface, action rows, form/control rows, split panes, cards, status/empty/error/loading blocks, and badges where their semantics match.
- Update shared examples and test templates before broad adoption; do not make a new generic component for a pattern that only occurs once or twice.

**Exit criteria:** shared patterns have documented variants and states; representative use cases render consistently in both themes; keyboard and accessible semantics remain correct.

### Phase 4 — Pilot, then migrate the full app in vertical slices

- Pilot on a small but representative set: a simple formatter/generator, an API tool with method/status badges, a multi-tab tool, and a complex tool with editor/split-pane layout.
- Compare screenshots and interaction states before/after. Adjust the shared pattern API from pilot findings before migrating the rest.
- Migrate shell and shared surfaces first (toolbar, sidebar, home, options panels, tool tabs), then move through JSON, SQL, .NET/EF, API, Frontend, General, and References tools.
- For each stylesheet, replace repeated declarations with shared tokens/patterns, remove only superseded rules, and preserve local editor sizing, data visualization, syntax, and domain-specific states.
- Keep each slice reviewable and reversible. Avoid a one-shot search/replace across all files; update HTML class usage and CSS together, then verify every affected state.
- Keep the home contribution link aligned with the canonical repository URL.

**Exit criteria:** every registered tool surface has been migrated or has a documented reason to retain local CSS; no accidental visual/behavior changes are accepted as "cleanup."

### Phase 5 — Accessibility, responsive, and theme audit

- Check every shared control and representative tool screen in light/dark themes, desktop/tablet/phone widths, keyboard-only operation, and reduced-motion settings.
- Verify contrast, visible focus, target sizes, selected/disabled/loading/error states, text scaling, wrapping, overflow, and tooltip/accessible-name behavior.
- Keep the existing desktop-oriented toolbar and drawer model; do not add persistent bottom navigation. Confirm compact drawer controls work without hiding editors or fixed actions.
- Make sidebar tool activation keyboard-operable and provide complete workspace-tab ARIA/keyboard behavior.

**Exit criteria:** shared components meet their documented contrast/focus/state standards; exceptions and tool-specific deviations are recorded.

### Phase 6 — Regression gates and ongoing governance

- Add focused visual/component tests for shared action-button variants, tab active/focus states, header wrapping/actions, semantic theme tokens, and accessibility behavior.
- Run targeted tests per migrated slice, the full unit suite, production build, and a visual smoke matrix. Track CSS output size against the Phase 1 baseline; avoid regressions from importing heavy shared component code.
- Check service-worker/offline behavior, startup theme paint, browser storage-disabled behavior, and editor layout after shared CSS changes.
- Add a review checklist for new tools: reuse existing shared patterns first, keep unique styling local, use semantic tokens, and include light/dark/responsive states.
- Record remaining bugs with severity, reproduction steps, affected surfaces, and acceptance criteria.

**Exit criteria:** build/tests pass; measured CSS output and screenshots show no regressions; future contributors have a clear path to avoid reintroducing duplicated patterns.

## Suggested priority order

1. Inventory and baseline all component styles; identify true duplicates and define canonical ownership.
2. Standardize action buttons, tabs/segmented controls, and headers in shared patterns.
3. Complete semantic color review and measured contrast in both themes.
4. Migrate shell and shared surfaces, then tool domains in reviewable slices.
5. Finish keyboard, focus, touch-target, and responsive checks without adding persistent bottom navigation.
6. Run regression gates and document any remaining tool-specific deviations or functional bugs.
