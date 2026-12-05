import { Component, Input, OnChanges, OnInit, SimpleChanges, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { DISMISSED_BANNERS_STORAGE_KEY } from '../../core/app-data.service';

function readDismissedBannerKeys(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(DISMISSED_BANNERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

@Component({
  selector: 'app-browser-limitation-banner',
  standalone: true,
  imports: [MatIconModule],
  host: {
    '[hidden]': 'dismissed()',
  },
  template: `
    @if (!dismissed()) {
      <div class="browser-notice" [class.compact]="!expanded()" role="note">
        <div class="browser-notice-header">
          <div class="browser-notice-title-wrap">
            <mat-icon class="browser-notice-icon" aria-hidden="true">info</mat-icon>
            <span class="browser-notice-title">{{ title }}</span>
            @if (!expanded() && summary) {
              <span class="browser-notice-summary">{{ summary }}</span>
            }
          </div>
          <div class="browser-notice-actions">
            @if (details.length > 0) {
              <button
                type="button"
                class="browser-notice-toggle"
                (click)="expanded.set(!expanded())"
                [attr.aria-expanded]="expanded()"
              >
                <span>{{ expanded() ? 'Hide details' : 'Details' }}</span>
                <mat-icon aria-hidden="true">{{
                  expanded() ? 'expand_less' : 'expand_more'
                }}</mat-icon>
              </button>
            }
            <button
              type="button"
              class="browser-notice-close"
              (click)="dismiss()"
              [attr.aria-label]="title ? 'Dismiss ' + title : 'Dismiss notice'"
            >
              <mat-icon aria-hidden="true">close</mat-icon>
            </button>
          </div>
        </div>
        @if (expanded() && details.length > 0) {
          <ul class="browser-notice-list">
            @for (item of details; track item) {
              <li>{{ item }}</li>
            }
          </ul>
        }
      </div>
    }
  `,
  styles: [
    `
      :host([hidden]) {
        display: none;
      }

      .browser-notice {
        border: 1px solid
          color-mix(in srgb, var(--mat-sys-primary) 28%, var(--mat-sys-outline-variant));
        background: color-mix(
          in srgb,
          var(--mat-sys-primary-container) 32%,
          var(--mat-sys-surface-container)
        );
        color: var(--mat-sys-on-surface);
        border-radius: 8px;
        padding: 8px 12px;
        font-size: 0.8rem;
        line-height: 1.4;
      }

      .browser-notice-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }

      .browser-notice-title-wrap {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
        flex-wrap: wrap;
      }

      .browser-notice-icon {
        font-size: 16px;
        width: 16px;
        height: auto;
        color: var(--mat-sys-primary);
        flex-shrink: 0;
      }

      .browser-notice-title {
        font-weight: 600;
        color: var(--mat-sys-on-surface);
      }

      .browser-notice-summary {
        color: var(--mat-sys-on-surface-variant);
      }

      .browser-notice-actions {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
        margin-left: auto;
      }

      .browser-notice-toggle {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        border: none;
        background: transparent;
        color: var(--mat-sys-primary);
        font-size: 0.78rem;
        font-weight: 600;
        cursor: pointer;
        padding: 2px 4px;
        border-radius: 4px;
      }

      .browser-notice-toggle:hover {
        background: color-mix(in srgb, var(--mat-sys-primary) 10%, transparent);
      }

      .browser-notice-toggle:focus-visible,
      .browser-notice-close:focus-visible {
        outline: 2px solid var(--mat-sys-primary);
        outline-offset: 2px;
      }

      .browser-notice-toggle mat-icon {
        font-size: 16px;
        width: 16px;
        height: auto;
      }

      .browser-notice-close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-inline-size: 24px;
        min-block-size: 24px;
        padding: 2px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: var(--mat-sys-on-surface-variant);
        cursor: pointer;
      }

      .browser-notice-close:hover {
        background: color-mix(in srgb, var(--mat-sys-on-surface) 8%, transparent);
        color: var(--mat-sys-on-surface);
      }

      .browser-notice-close mat-icon {
        font-size: 16px;
        width: 16px;
        height: auto;
        line-height: 16px;
      }

      .browser-notice-list {
        margin: 8px 0 2px 24px;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
        color: var(--mat-sys-on-surface-variant);
      }
    `,
  ],
})
export class BrowserLimitationBanner implements OnInit, OnChanges {
  @Input({ required: true }) title = 'Browser-only mode';
  @Input() summary = '';
  @Input() details: string[] = [];
  @Input() startExpanded = false;
  @Input() storageKey = '';

  expanded = signal(false);
  dismissed = signal(false);

  ngOnInit(): void {
    this.expanded.set(this.startExpanded);
    this.syncDismissedState();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['title'] || changes['storageKey']) {
      this.syncDismissedState();
    }
  }

  dismiss(): void {
    this.dismissed.set(true);
    const key = this.resolvedStorageKey();
    if (!key) return;
    try {
      if (typeof localStorage === 'undefined') return;
      const existing = readDismissedBannerKeys();
      if (!existing.includes(key)) {
        localStorage.setItem(DISMISSED_BANNERS_STORAGE_KEY, JSON.stringify([...existing, key]));
      }
    } catch {
      // Ignore storage access failures.
    }
  }

  private resolvedStorageKey(): string {
    return (this.storageKey || this.title).trim();
  }

  private syncDismissedState(): void {
    const key = this.resolvedStorageKey();
    if (!key) {
      this.dismissed.set(false);
      return;
    }
    this.dismissed.set(readDismissedBannerKeys().includes(key));
  }
}
