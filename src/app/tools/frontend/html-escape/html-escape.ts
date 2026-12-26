import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { copyWithSignal } from '../../../shared/browser-utils';
import { escapeHtml, unescapeHtml } from '../../../core/engines/encoding-hash-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

@Component({
  selector: 'app-html-escape',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="tool-surface-inner">
      <div class="html-toolbar">
        <div class="direction-toggle-group">
          <button
            type="button"
            class="direction-btn"
            [class.active]="action() === 'escape'"
            [attr.aria-pressed]="action() === 'escape'"
            (click)="setAction('escape')"
            matTooltip="Escape HTML characters into entities"
          >
            <mat-icon>code</mat-icon>
            <span>HTML &rarr; Escaped</span>
          </button>

          <button
            type="button"
            class="direction-swap-btn"
            (click)="swap()"
            matTooltip="Swap conversion direction and flip input/output"
            aria-label="Swap conversion direction"
          >
            <mat-icon>swap_horiz</mat-icon>
          </button>

          <button
            type="button"
            class="direction-btn"
            [class.active]="action() === 'unescape'"
            [attr.aria-pressed]="action() === 'unescape'"
            (click)="setAction('unescape')"
            matTooltip="Unescape HTML entities back into HTML"
          >
            <mat-icon>html</mat-icon>
            <span>Escaped &rarr; HTML</span>
          </button>
        </div>
        @if (action() === 'escape') {
          <label class="html-check">
            <input
              type="checkbox"
              [ngModel]="includeSpaces()"
              (ngModelChange)="includeSpaces.set($event)"
            />
            <span>Convert spaces to &amp;nbsp;</span>
          </label>
        }
      </div>

      <div class="html-grid">
        <div class="pane">
          <label class="pane-label">Input</label>
          <textarea
            class="html-textarea"
            [ngModel]="inputText()"
            (ngModelChange)="inputText.set($event)"
            rows="10"
            aria-label="HTML escape input"
          ></textarea>
        </div>
        <div class="pane">
          <div class="pane-head">
            <label class="pane-label">Output</label>
            <button
              type="button"
              matButton="outlined"
              class="btn-copy btn-copy--sm"
              [class.copied]="copied()"
              (click)="copyResult()"
            >
              <mat-icon aria-hidden="true">{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
              <span>{{ copied() ? 'Copied' : 'Copy' }}</span>
            </button>
          </div>
          <textarea class="html-textarea" [value]="outputText()" readonly rows="10"
            aria-label="HTML escape output"></textarea>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1;
      }
      .html-toolbar {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        border-radius: 8px;
        background: var(--mat-sys-surface-container);
      }
      .html-check {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 0.82rem;
        cursor: pointer;
      }
      .html-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .pane {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }
      .pane-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .pane-label {
        font-size: 0.8rem;
        font-weight: 600;
        color: var(--mat-sys-on-surface-variant);
      }
      .html-textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 10px;
        border-radius: 8px;
        border: 1px solid var(--mat-sys-outline-variant);
        background: var(--mat-sys-surface);
        color: var(--mat-sys-on-surface);
        font-family: 'Roboto Mono', monospace;
        font-size: 0.84rem;
        resize: vertical;
        outline: none;
        transition:
          border-color 0.2s,
          box-shadow 0.2s;
      }
      .html-textarea:focus {
        border-color: var(--mat-sys-primary);
        box-shadow: 0 0 0 1px var(--mat-sys-primary);
      }
      @media (forced-colors: active) {
        .html-textarea:focus-visible {
          outline: 2px solid Highlight;
        }
      }
      @media (max-width: 820px) {
        .html-grid {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
})
export class HtmlEscape implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  inputText = signal('');
  action = signal<'escape' | 'unescape'>('escape');
  includeSpaces = signal(false);
  copied = signal(false);

  outputText = computed(() =>
    this.action() === 'escape'
      ? escapeHtml(this.inputText(), this.includeSpaces())
      : unescapeHtml(this.inputText()),
  );

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'html-escape');
    this.toolState.connect(
      () => this.readState(),
      (s) => this.restoreState(s),
      this.injector,
    );
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { inputText: this.inputText() },
      output: {},
      options: { action: this.action(), includeSpaces: this.includeSpaces() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.inputText.set(typeof s.input['inputText'] === 'string' ? s.input['inputText'] : '');
    this.action.set(s.options['action'] === 'unescape' ? 'unescape' : 'escape');
    this.includeSpaces.set(s.options['includeSpaces'] === true);
  }

  setAction(next: 'escape' | 'unescape'): void {
    if (this.action() === next) return;
    const out = this.outputText();
    if (out) {
      this.inputText.set(out);
    }
    this.action.set(next);
  }

  swap(): void {
    this.setAction(this.action() === 'escape' ? 'unescape' : 'escape');
  }

  copyResult(): void {
    copyWithSignal(this.outputText(), this.copied, 1500);
  }
}
