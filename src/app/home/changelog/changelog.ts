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
      'New developer tools across JSON, API, Frontend, General, and References (including EF Core Cheatsheet), lazy tool loading, engine and reference upgrades, Home Options backup/restore, and Material 3 UI refinements.',
    isLatest: true,
    entries: [
      {
        category: 'Added',
        title: 'New JSON, API & Frontend tools',
        description:
          'Added JSON ↔ CSV, XML Formatter, URL Builder (with HTTP status reference), Base64 Codec, URL Encoder/Decoder, and HTML Escape.',
      },
      {
        category: 'Added',
        title: 'New General & Reference tools',
        description:
          'Added EF Core Cheatsheet, Unified Diff (with OpenAPI & SQL Schema diff modes), Hash & HMAC Generator, Cron Helper, Random Data Generator, and Regex Library.',
      },
      {
        category: 'Added',
        title: 'Home Options, Changelog & dismissible banners',
        description:
          'Added IndexedDB workspace backup/restore, recently closed tab history, local data resets, an in-app Changelog, and dismissible browser-limitation banners.',
      },
      {
        category: 'Improved',
        title: 'Upgraded tools, engines & references',
        description:
          'Added lazy tool loading, CLI Cheatsheet overhaul (All view, starred favorites, flags, Shell & Net), Regex Library Logs & Config and VS Code filter, XML Formatter stats/actions, EF Migrations executable copy, GUID v7/converter, HTTP collections & environments, Feature Generator file tree, and JSON tree/worker mode.',
      },
      {
        category: 'Improved',
        title: 'Navigation shell & Material 3 UI',
        description:
          'Refined the top toolbar and category-filtered sidebar, added pre-paint dark theme, and unified native selects, copy buttons, Swagger-standard HTTP method tokens, and shared CSS.',
      },
      {
        category: 'Fixed',
        title: 'Reactivity, isolation & stability',
        description:
          'Fixed Feature Generator reactive sidebar options, tool sidebar drawer state across Home and tab switches, JS Playground Web Worker isolation, Monaco worker cleanup, and engine edge cases.',
      },
      {
        category: 'Changed',
        title: 'Streamlined tool lineup & migrations',
        description:
          'Consolidated References, retired EF Entity Configuration, EF DbContext Generator, LINQ Assistant, NuGet Package Helper, and OpenAPI Viewer diff tab (dedicated OpenAPI diff lives in Unified Diff), and migrated legacy routes.',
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
