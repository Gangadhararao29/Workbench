import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { copyWithSignal } from '../../../shared/browser-utils';
import {
  decodeUrlText,
  encodeUrlText,
  type UrlEncodeMode,
} from '../../../core/engines/encoding-hash-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

@Component({
  selector: 'app-url-encoder',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="wb-tool-shell">
      <div class="wb-tool-bar">
        <div class="wb-bar-group">
          <div class="wb-seg" role="group" aria-label="URL encoding direction">
            <button
              type="button"
              class="wb-seg-btn"
              [class.active]="action() === 'encode'"
              [attr.aria-pressed]="action() === 'encode'"
              (click)="setAction('encode')"
              matTooltip="Encode text into URL-safe format"
            >
              <span>Text &rarr; URL</span>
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
              [class.active]="action() === 'decode'"
              [attr.aria-pressed]="action() === 'decode'"
              (click)="setAction('decode')"
              matTooltip="Decode percent-encoded URL back into text"
            >
              <span>URL &rarr; Text</span>
            </button>
          </div>

          <span class="wb-bar-divider"></span>

          <select
            class="wb-control-select"
            [ngModel]="mode()"
            (ngModelChange)="mode.set($event)"
            aria-label="URL encoding mode"
          >
            <option value="component">encodeURIComponent (values)</option>
            <option value="uri">encodeURI (full URL)</option>
            <option value="form">Form URL-Encoded (+ spaces)</option>
          </select>

          <label class="enc-check">
            <input
              type="checkbox"
              [ngModel]="lineByLine()"
              (ngModelChange)="lineByLine.set($event)"
            />
            <span>Line-by-line batch</span>
          </label>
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
              class="enc-textarea"
              [ngModel]="inputText()"
              (ngModelChange)="inputText.set($event)"
              placeholder="Enter URL or text..."
              aria-label="URL encoder input"
            ></textarea>
          </div>
        </div>
        <div class="wb-pane">
          <div class="wb-pane-header">
            <span class="wb-pane-title">Output</span>
            <div class="wb-pane-right">
              <span class="wb-stat">{{ result().output.length }} chars</span>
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
          @if (result().error) {
            <div class="wb-inline-alert" role="alert">
              <mat-icon>error_outline</mat-icon>
              <span>{{ result().error }}</span>
            </div>
          }
          <div class="wb-pane-body">
            <textarea
              class="enc-textarea"
              [value]="result().output"
              readonly
              aria-label="URL encoder output"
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
      .enc-check {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--mat-sys-on-surface-variant);
        cursor: pointer;
        user-select: none;
      }
      .enc-check input {
        accent-color: var(--mat-sys-primary);
      }
      .enc-textarea {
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
      .enc-textarea::placeholder {
        color: var(--mat-sys-on-surface-variant);
        opacity: 0.6;
      }
      @media (forced-colors: active) {
        .enc-textarea:focus-visible {
          outline: 2px solid Highlight;
        }
      }
    `,
  ],
})
export class UrlEncoder implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  inputText = signal('');
  action = signal<'encode' | 'decode'>('encode');
  mode = signal<UrlEncodeMode>('component');
  lineByLine = signal(false);
  copied = signal(false);

  result = computed(() => {
    const raw = this.inputText();
    if (!raw) return { output: '', error: '' };
    const fn = this.action() === 'encode' ? encodeUrlText : decodeUrlText;
    try {
      if (this.lineByLine()) {
        const out = raw
          .split(/\r?\n/)
          .map((line) => fn(line, this.mode()))
          .join('\n');
        return { output: out, error: '' };
      }
      return { output: fn(raw, this.mode()), error: '' };
    } catch (e) {
      return { output: '', error: (e as Error).message || 'Invalid URL encoding' };
    }
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'url-encoder');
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
      options: { action: this.action(), mode: this.mode(), lineByLine: this.lineByLine() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.inputText.set(typeof s.input['inputText'] === 'string' ? s.input['inputText'] : '');
    this.action.set(s.options['action'] === 'decode' ? 'decode' : 'encode');
    const mode = s.options['mode'];
    this.mode.set(mode === 'uri' || mode === 'form' ? mode : 'component');
    this.lineByLine.set(s.options['lineByLine'] === true);
  }

  setAction(next: 'encode' | 'decode'): void {
    if (this.action() === next) return;
    const out = this.result().output;
    if (out) {
      this.inputText.set(out);
    }
    this.action.set(next);
  }

  swap(): void {
    this.setAction(this.action() === 'encode' ? 'decode' : 'encode');
  }

  copyResult(): void {
    copyWithSignal(this.result().output, this.copied, 1500);
  }
}
