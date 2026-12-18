import { Component, Input, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { copyWithKeySignal } from '../../../shared/browser-utils';
import {
  REGEX_PATTERN_CATEGORIES,
  REGEX_PATTERN_LIBRARY,
  type RegexPatternEntry,
} from '../../../core/references/regex-patterns';

@Component({
  selector: 'app-regex-library',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule],
  template: `
    <div class="tool-surface-inner">
      <span class="sr-only" role="status" aria-live="polite">{{ copyAnnouncement() }}</span>
      <div class="lib-bar">
        <label class="sr-only" for="regex-library-search">Search regex patterns</label>
        <input
          id="regex-library-search"
          type="search"
          class="lib-search"
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
          aria-label="Search regex patterns"
          placeholder="Search by pattern, purpose, category, or tag..."
        />
        <div class="lib-filter-row">
          <div class="cat-pills" role="group" aria-label="Filter regex patterns by category">
            @for (cat of categories; track cat) {
              <button
                type="button"
                class="pill"
                [class.active]="category() === cat"
                [attr.aria-pressed]="category() === cat"
                (click)="category.set(cat)"
              >
                {{ cat }}
              </button>
            }
          </div>
          <button
            type="button"
            class="pill pill--vscode"
            [class.active]="vsCodeOnly()"
            [attr.aria-pressed]="vsCodeOnly()"
            (click)="vsCodeOnly.set(!vsCodeOnly())"
            aria-label="Filter to patterns compatible with VS Code Find and Replace"
          >
            VS Code only
          </button>
        </div>
        <div class="result-count" role="status" aria-live="polite">
          {{ filtered().length }} {{ filtered().length === 1 ? 'pattern' : 'patterns' }}
        </div>
      </div>

      <section class="lib-list" aria-label="Regex pattern results">
        @for (item of filtered(); track item.id) {
          <article class="lib-card">
            <div class="card-head">
              <div class="card-title">
                <span class="cat-tag">{{ item.category }}</span>
                @if (item.vsCodeSupported) {
                  <span class="vscode-tag">VS Code</span>
                }
                <h2>{{ item.name }}</h2>
              </div>
              <div class="card-actions">
                <button
                  type="button"
                  matButton="outlined"
                  class="btn-copy btn-copy--sm"
                  [class.copied]="copiedId() === item.id"
                  [attr.aria-label]="'Copy regex pattern: ' + item.name"
                  (click)="copyPattern(item)"
                >
                  <mat-icon aria-hidden="true">{{ copiedId() === item.id ? 'check' : 'content_copy' }}</mat-icon>
                  <span>{{ copiedId() === item.id ? 'Copied' : 'Copy' }}</span>
                </button>
                <button
                  type="button"
                  matButton="filled"
                  class="mini-btn"
                  [attr.aria-label]="'Test ' + item.name + ' in Regex Tester'"
                  (click)="testPattern(item)"
                >
                  <mat-icon aria-hidden="true">play_arrow</mat-icon>
                  <span>Test</span>
                </button>
              </div>
            </div>
            <p class="card-desc">{{ item.description }}</p>
            <code class="pattern-code">/{{ item.pattern }}/{{ item.flags }}</code>
            <p class="sample-line">
              <span>Matches:</span>
              <code>{{ item.sampleMatch }}</code>
            </p>
            @if (item.sampleNonMatch?.length) {
              <p class="sample-nonmatch">
                <span>Does not match:</span>
                @for (sample of item.sampleNonMatch; track sample) {
                  <code>{{ sample }}</code>
                }
              </p>
            }
          </article>
        } @empty {
          <div class="empty-state" role="status">
            <mat-icon aria-hidden="true">search_off</mat-icon>
            <p>No patterns match these filters.</p>
            <button type="button" matButton="outlined" (click)="resetFilters()">Reset filters</button>
          </div>
        }
      </section>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex: 1;
        flex-direction: column;
      }

      .lib-bar {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .lib-search {
        box-sizing: border-box;
        width: 100%;
        min-height: 40px;
        padding: 8px 12px;
        border: 1px solid var(--mat-sys-outline-variant);
        border-radius: 8px;
        background: var(--mat-sys-surface);
        color: var(--mat-sys-on-surface);
        font: inherit;
        outline: none;
        transition:
          border-color 0.2s,
          box-shadow 0.2s;
      }

      .lib-search:focus-visible {
        border-color: var(--mat-sys-primary);
        outline: 2px solid var(--mat-sys-primary);
        outline-offset: 2px;
      }

      .lib-filter-row {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
      }

      .cat-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .pill {
        min-height: 32px;
        padding: 5px 10px;
        border: 1px solid var(--mat-sys-outline-variant);
        border-radius: 999px;
        background: var(--mat-sys-surface-container);
        color: var(--mat-sys-on-surface-variant);
        font: inherit;
        font-size: 0.78rem;
        cursor: pointer;
      }

      .pill.active {
        border-color: var(--mat-sys-primary);
        background: var(--mat-sys-primary);
        color: var(--mat-sys-on-primary);
      }

      .pill--vscode.active {
        border-color: var(--mat-sys-tertiary);
        background: var(--mat-sys-tertiary);
        color: var(--mat-sys-on-tertiary);
      }

      .pill:focus-visible,
      .card-actions button:focus-visible {
        outline: 2px solid var(--mat-sys-primary);
        outline-offset: 2px;
      }

      .result-count {
        color: var(--mat-sys-on-surface-variant);
        font-size: 0.8rem;
      }

      .lib-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .lib-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 14px;
        border: 1px solid var(--mat-sys-outline-variant);
        border-radius: 10px;
        background: var(--mat-sys-surface-container);
      }

      .card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }

      .card-title {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }

      .card-title h2 {
        flex-basis: 100%;
        margin: 2px 0 0;
        color: var(--mat-sys-on-surface);
        font-size: 1rem;
        line-height: 1.35;
      }

      .card-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .cat-tag,
      .vscode-tag {
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.72rem;
        font-weight: 600;
      }

      .cat-tag {
        background: var(--mat-sys-secondary-container);
        color: var(--mat-sys-on-secondary-container);
      }

      .vscode-tag {
        background: var(--mat-sys-tertiary-container);
        color: var(--mat-sys-on-tertiary-container);
      }

      .card-desc,
      .sample-line,
      .sample-nonmatch {
        margin: 0;
        color: var(--mat-sys-on-surface-variant);
        font-size: 0.82rem;
        line-height: 1.5;
      }

      .pattern-code {
        display: block;
        overflow-wrap: anywhere;
        padding: 9px 10px;
        border-radius: 6px;
        background: var(--mat-sys-surface-container-high);
        color: var(--mat-sys-on-surface);
        font-family: 'Roboto Mono', Consolas, monospace;
        font-size: 0.8rem;
      }

      .sample-line,
      .sample-nonmatch {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 6px;
      }

      .sample-line code,
      .sample-nonmatch code {
        overflow-wrap: anywhere;
        color: var(--mat-sys-on-surface);
        font-family: 'Roboto Mono', Consolas, monospace;
      }

      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 24px;
        border: 1px dashed var(--mat-sys-outline-variant);
        border-radius: 10px;
        color: var(--mat-sys-on-surface-variant);
        text-align: center;
      }

      .empty-state p {
        margin: 0;
      }

      @media (max-width: 600px) {
        .lib-filter-row {
          flex-direction: column;
        }

        .card-head {
          align-items: flex-start;
        }
      }

      @media (forced-colors: active) {
        .pill.active {
          outline: 2px solid Highlight;
        }
      }
    `,
  ],
})
export class RegexLibrary {
  @Input({ required: true }) instanceId!: string;
  private readonly router = inject(Router);

  readonly categories = ['All', ...REGEX_PATTERN_CATEGORIES] as const;
  search = signal('');
  category = signal<string>('All');
  vsCodeOnly = signal(false);
  copiedId = signal<string | null>(null);
  copyAnnouncement = signal('');

  filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.category();
    const onlyVsCode = this.vsCodeOnly();
    return REGEX_PATTERN_LIBRARY.filter((p) => {
      if (cat !== 'All' && p.category !== cat) return false;
      if (onlyVsCode && !p.vsCodeSupported) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.pattern.toLowerCase().includes(q) ||
        p.sampleMatch.toLowerCase().includes(q) ||
        Boolean(p.tags?.some((t) => t.toLowerCase().includes(q)))
      );
    });
  });

  resetFilters(): void {
    this.search.set('');
    this.category.set('All');
    this.vsCodeOnly.set(false);
  }

  async copyPattern(entry: RegexPatternEntry): Promise<boolean> {
    const copied = await copyWithKeySignal(entry.pattern, entry.id, this.copiedId, 1500);
    this.copyAnnouncement.set(
      copied
        ? `${entry.name} copied to clipboard.`
        : 'Copy failed. Select the pattern and copy it manually.',
    );
    return copied;
  }

  testPattern(entry: RegexPatternEntry): void {
    void this.router.navigate(['/tools', 'regex-tester'], {
      queryParams: {
        pattern: entry.pattern,
        flags: entry.flags || 'g',
        sample: entry.sampleMatch,
      },
    });
  }
}

