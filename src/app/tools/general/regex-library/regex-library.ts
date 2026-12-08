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
      <div class="lib-bar">
        <input
          type="text"
          class="lib-search"
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
          placeholder="Search regex patterns (c#, async, deadlock, ef-core, sql, logs, bearer, uuid)..."
        />
        <div class="cat-pills">
          @for (cat of categories; track cat) {
            <button type="button" class="pill" [class.active]="category() === cat" (click)="category.set(cat)">{{ cat }}</button>
          }
          <button
            type="button"
            class="pill pill--vscode"
            [class.active]="vsCodeOnly()"
            (click)="vsCodeOnly.set(!vsCodeOnly())"
            title="Show only patterns compatible with VS Code Find & Replace"
          >
            VS Code only
          </button>
        </div>
      </div>

      <div class="lib-list">
        @for (item of filtered(); track item.id) {
          <div class="lib-card">
            <div class="card-head">
              <div>
                <span class="cat-tag">{{ item.category }}</span>
                @if (item.vsCodeSupported) {
                  <span class="vscode-tag">VS Code</span>
                }
                <strong>{{ item.name }}</strong>
              </div>
              <div class="card-actions">
                <button type="button" matButton="outlined" class="btn-copy btn-copy--sm" [class.copied]="copiedId() === item.id" (click)="copyPattern(item)">
                  <mat-icon aria-hidden="true">{{ copiedId() === item.id ? 'check' : 'content_copy' }}</mat-icon>
                  <span>{{ copiedId() === item.id ? 'Copied' : 'Copy' }}</span>
                </button>
                <button type="button" matButton="filled" class="mini-btn" (click)="testPattern(item)">
                  <mat-icon>play_arrow</mat-icon>
                  <span>Test in Regex Tester</span>
                </button>
              </div>
            </div>
            <p class="card-desc">{{ item.description }}</p>
            <code class="pattern-code">/{{ item.pattern }}/{{ item.flags }}</code>
            <div class="sample-line">Sample match: <code>{{ item.sampleMatch }}</code></div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; flex: 1; }
    .lib-bar { display: flex; flex-direction: column; gap: 8px; }
    .lib-search { height: 36px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); box-sizing: border-box; outline: none; transition: border-color 0.2s, box-shadow 0.2s; }
    .lib-search:focus { border-color: var(--mat-sys-primary); box-shadow: 0 0 0 1px var(--mat-sys-primary); }
    @media (forced-colors: active) { .lib-search:focus-visible { outline: 2px solid Highlight; } }
    .cat-pills { display: flex; gap: 6px; flex-wrap: wrap; }
    .pill { border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface-variant); padding: 4px 10px; border-radius: 999px; font-size: 0.78rem; cursor: pointer; }
    .pill.active { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); border-color: var(--mat-sys-primary); }
    .pill--vscode.active { background: var(--mat-sys-tertiary); color: var(--mat-sys-on-tertiary); border-color: var(--mat-sys-tertiary); }
    .lib-list { display: flex; flex-direction: column; gap: 10px; }
    .lib-card { padding: 12px; border-radius: 10px; background: var(--mat-sys-surface-container); border: 1px solid var(--mat-sys-outline-variant); display: flex; flex-direction: column; gap: 6px; }
    .card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .card-actions { display: flex; gap: 6px; }
    .cat-tag { margin-right: 6px; padding: 2px 8px; border-radius: 999px; font-size: 0.72rem; font-weight: 600; background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); }
    .vscode-tag { margin-right: 8px; padding: 2px 7px; border-radius: 999px; font-size: 0.7rem; font-weight: 600; background: var(--mat-sys-tertiary-container); color: var(--mat-sys-on-tertiary-container); }
    .card-desc { margin: 0; font-size: 0.82rem; color: var(--mat-sys-on-surface-variant); }
    .pattern-code { padding: 8px 10px; border-radius: 6px; background: var(--mat-sys-surface-container-high); font-family: 'Roboto Mono', monospace; font-size: 0.8rem; word-break: break-all; }
    .sample-line { font-size: 0.76rem; color: var(--mat-sys-on-surface-variant); }
    .mini-btn { height: 28px !important; font-size: 0.76rem !important; }
  `],
})
export class RegexLibrary {
  @Input({ required: true }) instanceId!: string;
  private readonly router = inject(Router);

  readonly categories = ['All', ...REGEX_PATTERN_CATEGORIES] as const;
  search = signal('');
  category = signal<string>('All');
  vsCodeOnly = signal(false);
  copiedId = signal<string | null>(null);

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

  copyPattern(entry: RegexPatternEntry): void {
    copyWithKeySignal(entry.pattern, entry.id, this.copiedId, 1500);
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

