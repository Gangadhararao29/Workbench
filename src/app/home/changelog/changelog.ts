import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

export type ChangeCategory = 'Added' | 'Improved' | 'Fixed' | 'Changed';

export interface ChangelogEntry {
  category: ChangeCategory;
  title: string;
  description: string;
}

export interface ChangelogRelease {
  version: string;
  date: string;
  summary: string;
  isLatest?: boolean;
  entries: ChangelogEntry[];
}

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: '26.12',
    date: 'December 2026',
    summary:
      'Command Palette (Ctrl/Cmd+K), Home History tab (open, recently used, and closed tabs), theme & layout overhaul for more content space, new tools across JSON/SQL/API/Frontend/General/References, Theme Selector with Auto/Custom presets, seasonal themes, auto-updating service worker, and hardened backup/restore.',
    isLatest: true,
    entries: [
      {
        category: 'Added',
        title: 'Command Palette (Ctrl/Cmd+K) & unified search',
        description:
          'Added a keyboard-driven Command Palette to quickly jump across favorites, recently used tools, all tools, and workspace actions, replacing the separate sidebar filter input by default.',
      },
      {
        category: 'Added',
        title: 'Home History tab',
        description:
          'Added a dedicated History tab on Home consolidating open tabs (newest first, with category, tab label, tool name, and opened time), recently used tools (deduplicated against open tabs and hidden when all are open), and recently closed tabs (moved out of Home Options).',
      },
      {
        category: 'Added',
        title: 'New JSON, SQL, API & Frontend tools',
        description:
          'Added JSON → SQL, SQL → JSON, JSON ↔ CSV, XML Formatter, URL Builder (with HTTP status reference), Base64 Codec, URL Encoder/Decoder, and HTML Escape.',
      },
      {
        category: 'Added',
        title: 'New General & Reference tools',
        description:
          'Added EF Core Cheatsheet, Unified Diff (with OpenAPI & SQL Schema diff modes), Hash & HMAC Generator, Cron Helper, Random Data Generator, and Regex Library.',
      },
      {
        category: 'Added',
        title: 'Theme Selector, auto-updates & Home Options',
        description:
          'Added a Theme Selector with Auto/Custom light & dark presets synced to Material 3 and Monaco themes, seasonal themes with animation toggle, automatic service-worker update checks and reload, IndexedDB workspace backup/restore, local data resets, and an in-app Changelog.',
      },
      {
        category: 'Improved',
        title: 'Workspace density & token alignment overhaul',
        description:
          'Redesigned the shell, Home dashboard, Home Options, and tool layouts with reduced padding, aligned design tokens, more content space, and cleaner compact cards and toolbars across light/dark and seasonal themes.',
      },
      {
        category: 'Improved',
        title: 'Upgraded engines, diffs & code generators',
        description:
          'Added JSON → C# Data generation mode, multi-row SSMS batch support in SQL Generator, deeper SQL Schema Diff (UNIQUE/CHECK constraints, indexes, computed columns, and migration blocking guards), faster single-pass JSON Diff with whitespace-ignore and YAML formatting in Unified Diff, dot-path nested unflattening in JSON ↔ CSV, and multipart/timeout/binary response support in HTTP Client.',
      },
      {
        category: 'Improved',
        title: 'Lazy loading, references & Material 3 UI',
        description:
          'Added lazy tool loading, shared default sample fixtures, Generated Files Explorer for API/OpenAPI output, CLI Cheatsheet overhaul (All view, starred favorites, flags, Shell & Net), Regex Library Logs & Config and VS Code filter, XML Formatter stats/actions, EF Migrations executable copy, GUID v7/converter, Feature Generator file tree, JSON tree/worker mode, and unified Material 3 styling and accessibility across tools.',
      },
      {
        category: 'Fixed',
        title: 'Tab reuse, reset behavior & seasonal theme fixes',
        description:
          'Prevented creating duplicate tab instances when clicking an already-open tool in the sidebar, fixed Reset app data to clear recently used tools (in memory and localStorage) alongside the confirmation summary, and fixed seasonal toolbar scene alignment and effects.',
      },
      {
        category: 'Fixed',
        title: 'Reliability, sandbox hardening & stability',
        description:
          'Hardened IndexedDB persistence, backup/restore verification, and quota error handling with active-operation update guards; locked down JS Playground Web Worker globals and fetch() origin rules; and fixed Feature Generator reactive options, tool sidebar drawer state, Monaco worker cleanup, and engine edge cases.',
      },
      {
        category: 'Changed',
        title: 'Client-side tool state persistence',
        description:
          'Removed automatic state redaction so client-side tools persist their inputs and outputs directly in local IndexedDB storage (exported backups include saved tab state; uploaded Base64 binary payloads stay in memory only).',
      },
      {
        category: 'Changed',
        title: 'Streamlined tool lineup & migrations',
        description:
          'Consolidated References, retired EF Entity Configuration, EF DbContext Generator, LINQ Assistant, NuGet Package Helper, and OpenAPI Viewer diff tab (dedicated OpenAPI diff lives in Unified Diff), folded SQL Generator SSMS batch output into main tabs, and migrated legacy routes.',
      },
    ],
  },
  {
    version: '26.10',
    date: 'October 2026',
    summary:
      'IndexedDB workspace persistence, Other Tools directory, expanded SQL & OpenAPI tooling, Material 3 UI refinements, and state-restore fixes.',
    entries: [
      {
        category: 'Added',
        title: 'IndexedDB tool state persistence',
        description:
          'Added IndexedDB-backed ToolState persistence so open tool instances, inputs, outputs, and options survive reloads.',
      },
      {
        category: 'Added',
        title: 'Other Tools curated directory',
        description:
          'Introduced a categorized catalog of external developer utilities with search, category filtering, and favorites.',
      },
      {
        category: 'Added',
        title: 'Categorized SQL Search query library',
        description:
          'Added a categorized, searchable SQL query library and expanded dialect-aware SQL Generator parsing, paging, CSV quoting, and T-SQL variable declarations.',
      },
      {
        category: 'Added',
        title: 'Production analytics integration',
        description:
          'Added Google Analytics page-view tracking for production builds.',
      },
      {
        category: 'Improved',
        title: 'OpenAPI Inspector endpoint explorer',
        description:
          'Refreshed endpoint grouping and search, generated cURL views, request/response metadata, and schema overviews.',
      },
      {
        category: 'Improved',
        title: 'Shell layout & Material 3 UI refinements',
        description:
          'Refined toolbar spacing, shared tool surfaces, and light/dark Material 3 theme contrast across tools.',
      },
      {
        category: 'Fixed',
        title: 'State restore & validation fixes',
        description:
          'Prevented state-save effect tracking loops, avoided duplicate .NET transforms on restore, formatted restored JSON documents, refined JSONPath controls, and validated timestamp year input.',
      },
      {
        category: 'Changed',
        title: 'Focused EF Core & home workspace',
        description:
          'Retired Documentation Hub and legacy EF LINQ / DbContext generators to keep EF Configuration and EF Migrations focused.',
      },
    ],
  },
  {
    version: '26.09',
    date: 'September 2026',
    summary:
      'JSON to YAML converter, pure engine architecture, library-backed JSON tools, Firebase feedback, and Script Runner hardening.',
    entries: [
      {
        category: 'Added',
        title: 'JSON to YAML converter',
        description:
          'Added a bi-directional JSON to YAML conversion tool with configurable formatting presets.',
      },
      {
        category: 'Added',
        title: 'In-app Feedback & Bug Reporting',
        description:
          'Added Firebase-backed feedback and bug report submission with severity levels, star ratings, and optional client diagnostics.',
      },
      {
        category: 'Added',
        title: 'Pure transformation engines & route reuse',
        description:
          'Extracted reusable pure engines for C#, SQL, EF Core, regex, GUIDs, and feature generation, plus RouteReuseStrategy for preserving tool views.',
      },
      {
        category: 'Improved',
        title: 'Upgraded JSON tooling engines',
        description:
          'Integrated jsondiffpatch, jsonpath-plus, and quicktype-core across JSON Diff, JSONPath, JSON to TypeScript, and JSON to C#.',
      },
      {
        category: 'Improved',
        title: 'Keyword-aware tool search & architecture docs',
        description:
          'Added tool search across names, descriptions, and domain keywords, along with architecture, performance, and security documentation.',
      },
      {
        category: 'Fixed',
        title: 'Script Runner hardening & layout fixes',
        description:
          'Resolved Script Runner sandboxing vulnerabilities, removed eager loading issues, and fixed shell/theme CSS spacing.',
      },
    ],
  },
  {
    version: '26.08',
    date: 'August 2026',
    summary:
      'Initial Developer Workbench release with tabbed workspaces, Monaco Editor, Options Panel, Terminal Git templates, and shared theming.',
    entries: [
      {
        category: 'Added',
        title: 'Core developer tool suites & workspace shell',
        description:
          'Launched multi-instance tabbed tools across JSON, .NET / C#, EF Core, SQL, API, Frontend, and General utilities with Monaco Editor and light/dark themes.',
      },
      {
        category: 'Added',
        title: 'Configurable Options Panel & Timestamp Engine',
        description:
          'Added the right-side Options Panel drawer for formatting, code generation, and regex settings, alongside multi-format timestamp conversion.',
      },
      {
        category: 'Improved',
        title: 'Terminal Git templates & Log Viewer overhaul',
        description:
          'Added Git command templates (status, stage, pull, diff, rebase, cherry-pick, revert, tag, worktree) and enhanced Log Viewer filtering and layout.',
      },
      {
        category: 'Improved',
        title: 'Centralized styles & theme overrides',
        description:
          'Unified shared tool styles in tool-common.css with consistent light and dark theme overrides across shell and tool components.',
      },
    ],
  },
];

@Component({
  selector: 'app-changelog',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  templateUrl: './changelog.html',
  styleUrls: ['./changelog.css'],
})
export class ChangelogComponent {
  readonly releases = CHANGELOG_RELEASES;
  readonly categories: readonly ('All' | ChangeCategory)[] = [
    'All',
    'Added',
    'Improved',
    'Fixed',
    'Changed',
  ];

  selectedCategory = signal<'All' | ChangeCategory>('All');

  filteredReleases = computed(() => {
    const filter = this.selectedCategory();
    if (filter === 'All') return this.releases;
    return this.releases
      .map((release) => ({
        ...release,
        entries: release.entries.filter((entry) => entry.category === filter),
      }))
      .filter((release) => release.entries.length > 0);
  });

  setCategory(category: 'All' | ChangeCategory): void {
    this.selectedCategory.set(category);
  }
}
