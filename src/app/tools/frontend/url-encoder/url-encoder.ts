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
    <div class="tool-surface-inner">
      <div class="enc-toolbar">
        <div class="direction-toggle-group">
          <button
            type="button"
            class="direction-btn"
            [class.active]="action() === 'encode'"
            [attr.aria-pressed]="action() === 'encode'"
            (click)="setAction('encode')"
            matTooltip="Encode text into URL-safe format"
          >
            <mat-icon>link</mat-icon>
            <span>Text &rarr; URL</span>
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
            [class.active]="action() === 'decode'"
            [attr.aria-pressed]="action() === 'decode'"
            (click)="setAction('decode')"
            matTooltip="Decode percent-encoded URL back into text"
          >
            <mat-icon>link_off</mat-icon>
            <span>URL &rarr; Text</span>
          </button>
        </div>

        <select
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

      <div class="enc-grid">
        <div class="pane">
          <label class="pane-label">Input</label>
          <textarea
            class="enc-textarea"
            [ngModel]="inputText()"
            (ngModelChange)="inputText.set($event)"
            rows="10"
            placeholder="Enter URL or text..."
            aria-label="URL encoder input"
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
          <textarea class="enc-textarea" [value]="result().output" readonly rows="10"
            aria-label="URL encoder output"></textarea>
          @if (result().error) {
            <div class="err-msg" role="alert">{{ result().error }}</div>
          }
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
      .enc-toolbar {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        border-radius: 8px;
        background: var(--mat-sys-surface-container);

      }
      .enc-check {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 0.82rem;
        cursor: pointer;
      }
      .enc-grid {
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
      .enc-textarea {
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
      .enc-textarea:focus {
        border-color: var(--mat-sys-primary);
        box-shadow: 0 0 0 1px var(--mat-sys-primary);
      }
      @media (forced-colors: active) {
        .enc-textarea:focus-visible {
          outline: 2px solid Highlight;
        }
      }
      .err-msg {
        font-size: 0.8rem;
        color: var(--mat-sys-error);
      }
      @media (max-width: 820px) {
        .enc-grid {
          grid-template-columns: 1fr;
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
