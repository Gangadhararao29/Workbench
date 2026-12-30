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
    <div class="wb-tool-shell">
      <div class="wb-tool-bar">
        <div class="wb-bar-group">
          <div class="wb-seg" role="group" aria-label="HTML escape direction">
            <button
              type="button"
              class="wb-seg-btn"
              [class.active]="action() === 'escape'"
              [attr.aria-pressed]="action() === 'escape'"
              (click)="setAction('escape')"
              matTooltip="Escape HTML characters into entities"
            >
              <span>HTML &rarr; Escaped</span>
            </button>

            <button
              type="button"
              class="wb-seg-swap"
              (click)="swap()"
              matTooltip="Swap conversion direction and flip input/output"
              aria-label="Swap conversion direction"
            >
              <mat-icon>swap_horiz</mat-icon>
            </button>

            <button
              type="button"
              class="wb-seg-btn"
              [class.active]="action() === 'unescape'"
              [attr.aria-pressed]="action() === 'unescape'"
              (click)="setAction('unescape')"
              matTooltip="Unescape HTML entities back into HTML"
            >
              <span>Escaped &rarr; HTML</span>
            </button>
          </div>
          @if (action() === 'escape') {
            <span class="wb-bar-divider"></span>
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
      </div>

      <div class="wb-split wb-split--stacked">
        <div class="wb-pane">
          <div class="wb-pane-header">
            <span class="wb-pane-title">Input</span>
            <div class="wb-pane-right">
              <span class="wb-stat">{{ inputText().length }} chars</span>
            </div>
          </div>
          <div class="wb-pane-body">
            <textarea
              class="html-textarea"
              [ngModel]="inputText()"
              (ngModelChange)="inputText.set($event)"
              placeholder="Paste HTML or escaped entities..."
              aria-label="HTML escape input"
            ></textarea>
          </div>
        </div>
        <div class="wb-pane">
          <div class="wb-pane-header">
            <span class="wb-pane-title">Output</span>
            <div class="wb-pane-right">
              <span class="wb-stat">{{ outputText().length }} chars</span>
              <button
                type="button"
                class="wb-ghost-btn wb-ghost-btn--sm"
                [class.copied]="copied()"
                (click)="copyResult()"
              >
                <mat-icon aria-hidden="true">{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
                <span>{{ copied() ? 'Copied' : 'Copy' }}</span>
              </button>
            </div>
          </div>
          <div class="wb-pane-body">
            <textarea
              class="html-textarea"
              [value]="outputText()"
              readonly
              aria-label="HTML escape output"
            ></textarea>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        height: 100%;
        min-height: 0;
        overflow: hidden;
      }
      .html-check {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--mat-sys-on-surface-variant);
        cursor: pointer;
        user-select: none;
      }
      .html-check input {
        accent-color: var(--mat-sys-primary);
      }
      .html-textarea {
        width: 100%;
        height: 100%;
        min-height: 110px;
        box-sizing: border-box;
        padding: 12px 14px;
        border: 0;
        background: transparent;
        color: var(--mat-sys-on-surface);
        font-family: var(--font-mono);
        font-size: 13px;
        line-height: 1.55;
        resize: none;
        outline: none;
      }
      .html-textarea::placeholder {
        color: var(--mat-sys-on-surface-variant);
        opacity: 0.6;
      }
      @media (forced-colors: active) {
        .html-textarea:focus-visible {
          outline: 2px solid Highlight;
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
