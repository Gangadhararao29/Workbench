import { Component, Input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-browser-limitation-banner',
  standalone: true,
  imports: [MatIconModule],
  template: `
    <div class="browser-notice" [class.compact]="!expanded()" role="note">
      <div class="browser-notice-header">
        <div class="browser-notice-title-wrap">
          <mat-icon class="browser-notice-icon">info</mat-icon>
          <span class="browser-notice-title">{{ title }}</span>
          @if (!expanded() && summary) {
            <span class="browser-notice-summary">{{ summary }}</span>
          }
        </div>
        @if (details.length > 0) {
          <button
            type="button"
            class="browser-notice-toggle"
            (click)="expanded.set(!expanded())"
            [attr.aria-expanded]="expanded()"
          >
            <span>{{ expanded() ? 'Hide details' : 'Details' }}</span>
            <mat-icon>{{ expanded() ? 'expand_less' : 'expand_more' }}</mat-icon>
          </button>
        }
      </div>
      @if (expanded() && details.length > 0) {
        <ul class="browser-notice-list">
          @for (item of details; track item) {
            <li>{{ item }}</li>
          }
        </ul>
      }
    </div>
  `,
  styles: [
    `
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

      .browser-notice-toggle mat-icon {
        font-size: 16px;
        width: 16px;
        height: auto;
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
export class BrowserLimitationBanner {
  @Input({ required: true }) title = 'Browser-only mode';
  @Input() summary = '';
  @Input() details: string[] = [];
  @Input() startExpanded = false;

  expanded = signal(false);

  ngOnInit(): void {
    this.expanded.set(this.startExpanded);
  }
}
