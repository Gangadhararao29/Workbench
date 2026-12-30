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
    <div class="wb-tool-shell">
      <span class="sr-only" role="status" aria-live="polite">{{ copyAnnouncement() }}</span>
      <div class="lib-bar">
        <div class="lib-search-row">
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
          <span class="result-count" role="status" aria-live="polite">
            {{ filtered().length }} {{ filtered().length === 1 ? 'pattern' : 'patterns' }}
          </span>
        </div>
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
      </div>

      <div class="wb-tool-scroll">
        <section class="lib-list" aria-label="Regex pattern results">
          @for (item of filtered(); track item.id) {
            <article class="lib-card">
              <div class="card-head">
                <div class="card-title">
                  <h2>{{ item.name }}</h2>
                  <span class="card-meta">
                    {{ item.category }}@if (item.vsCodeSupported) { · VS Code }
                  </span>
                </div>
                <div class="card-actions">
                  <button
                    type="button"
                    class="wb-ghost-btn wb-ghost-btn--bordered wb-ghost-btn--sm"
                    [class.copied]="copiedId() === item.id"
                    [attr.aria-label]="'Copy regex pattern: ' + item.name"
                    (click)="copyPattern(item)"
                  >
                    <mat-icon aria-hidden="true">{{ copiedId() === item.id ? 'check' : 'content_copy' }}</mat-icon>
                    <span>{{ copiedId() === item.id ? 'Copied' : 'Copy' }}</span>
                  </button>
                  <button
                    type="button"
                    class="wb-primary-btn wb-ghost-btn--sm"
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
              <button type="button" class="wb-ghost-btn wb-ghost-btn--bordered" (click)="resetFilters()">
                Reset filters
              </button>
            </div>
          }
        </section>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex: 1 1 0;
        flex-direction: column;
        min-height: 0;
        height: 100%;
      }

      .lib-bar {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px 16px;
        border-bottom: 1px solid var(--wb-border-subtle);
        background: var(--mat-sys-surface-container-low);
        flex-shrink: 0;
      }

      .lib-search-row {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .lib-search {
        box-sizing: border-box;
        flex: 1;
        height: 34px;
        padding: 0 12px;
        border: 1px solid var(--wb-border-subtle);
        border-radius: 6px;
        background: var(--mat-sys-surface);
        color: var(--mat-sys-on-surface);
        font: inherit;
        font-size: 0.82rem;
        outline: none;
      }

      .lib-search:focus-visible {
        border-color: var(--mat-sys-primary);
      }

      .result-count {
        color: var(--mat-sys-on-surface-variant);
        font-size: 0.76rem;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .lib-filter-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .cat-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }

      .pill {
        height: 26px;
        padding: 0 10px;
        border: 1px solid var(--wb-border-subtle);
        border-radius: 5px;
        background: transparent;
        color: var(--mat-sys-on-surface-variant);
        font: inherit;
        font-size: 0.74rem;
        cursor: pointer;
      }

      .pill:hover {
        color: var(--mat-sys-on-surface);
        background: color-mix(in srgb, var(--mat-sys-on-surface) 5%, transparent);
      }

      .pill.active {
        border-color: var(--mat-sys-primary);
        background: color-mix(in srgb, var(--mat-sys-primary) 12%, transparent);
        color: var(--mat-sys-primary);
        font-weight: 600;
      }

      .pill--vscode.active {
        border-color: var(--mat-sys-tertiary);
        background: color-mix(in srgb, var(--mat-sys-tertiary) 12%, transparent);
        color: var(--mat-sys-tertiary);
      }

      .pill:focus-visible,
      .card-actions button:focus-visible {
        outline: 2px solid var(--mat-sys-primary);
        outline-offset: 2px;
      }

      .lib-list {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
      }

      .lib-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 14px 16px;
        border-right: 1px solid var(--wb-border-subtle);
        border-bottom: 1px solid var(--wb-border-subtle);
        background: var(--mat-sys-surface);
      }

      .card-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }

      .card-title {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .card-title h2 {
        margin: 0;
        color: var(--mat-sys-on-surface);
        font-size: 0.9rem;
        font-weight: 600;
        line-height: 1.3;
      }

      .card-meta {
        font-size: 0.72rem;
        color: var(--mat-sys-on-surface-variant);
      }

      .card-actions {
        display: flex;
        flex-shrink: 0;
        gap: 6px;
      }

      .card-desc,
      .sample-line,
      .sample-nonmatch {
        margin: 0;
        color: var(--mat-sys-on-surface-variant);
        font-size: 0.78rem;
        line-height: 1.45;
      }

      .pattern-code {
        display: block;
        overflow-wrap: anywhere;
        padding: 8px 10px;
        border-radius: 6px;
        border: 1px solid var(--wb-border-subtle);
        background: var(--mat-sys-surface-container-low);
        color: var(--mat-sys-primary);
        font-family: var(--font-mono);
        font-size: 0.78rem;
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
        font-family: var(--font-mono);
        font-size: 0.75rem;
      }

      .empty-state {
        grid-column: 1 / -1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 40px 16px;
        color: var(--mat-sys-on-surface-variant);
        text-align: center;
      }

      .empty-state p {
        margin: 0;
        font-size: 0.84rem;
      }

      @media (max-width: 600px) {
        .lib-list {
          grid-template-columns: 1fr;
        }
        .lib-filter-row {
          flex-direction: column;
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

