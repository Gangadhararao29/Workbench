import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { copyWithSignal } from '../../../shared/browser-utils';
import { decodeBase64Utf8, encodeBase64Utf8 } from '../../../core/engines/encoding-hash-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

@Component({
  selector: 'app-base64-codec',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="tool-surface-inner">
      <div class="b64-toolbar">
        <div class="direction-toggle-group">
          <button
            type="button"
            class="direction-btn"
            [class.active]="action() === 'encode'"
            (click)="setAction('encode')"
            matTooltip="Encode UTF-8 text into Base64"
          >
            <mat-icon>lock</mat-icon>
            <span>Text &rarr; Base64</span>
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
            (click)="setAction('decode')"
            matTooltip="Decode Base64 back into UTF-8 text"
          >
            <mat-icon>lock_open</mat-icon>
            <span>Base64 &rarr; Text</span>
          </button>
        </div>

        @if (action() === 'encode') {
          <label class="b64-check"
            ><input type="checkbox" [ngModel]="urlSafe()" (ngModelChange)="urlSafe.set($event)" />
            URL-safe (- / _)</label
          >
          <label class="b64-check"
            ><input
              type="checkbox"
              [ngModel]="omitPadding()"
              (ngModelChange)="omitPadding.set($event)"
            />
            Omit = padding</label
          >
        }

        <label class="file-btn">
          <mat-icon>attach_file</mat-icon>
          <span>Load File → Base64</span>
          <input type="file" hidden (change)="onFileSelected($event)" />
        </label>
      </div>

      <div class="b64-grid">
        <div class="pane">
          <label class="pane-label">{{
            action() === 'encode' ? 'Plain UTF-8 Text' : 'Base64 / Base64URL Input'
          }}</label>
          <textarea
            class="b64-textarea"
            [ngModel]="inputText()"
            (ngModelChange)="inputText.set($event)"
            rows="10"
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
          <textarea class="b64-textarea" [value]="result().output" readonly rows="10"></textarea>
          @if (result().error) {
            <div class="err-msg">{{ result().error }}</div>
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
      .b64-toolbar {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        border-radius: 8px;
        background: var(--mat-sys-surface-container);

      }
      .b64-check {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 0.82rem;
        cursor: pointer;
      }
      .file-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border-radius: 6px;
        border: 1px solid var(--mat-sys-outline-variant);
        background: var(--mat-sys-surface);
        font-size: 0.8rem;
        cursor: pointer;
        transition:
          border-color 0.2s,
          color 0.2s,
          box-shadow 0.2s;
      }
      .file-btn:hover {
        border-color: var(--mat-sys-primary);
        color: var(--mat-sys-primary);
      }
      .file-btn:focus-within {
        border-color: var(--mat-sys-primary);
        box-shadow: 0 0 0 1px var(--mat-sys-primary);
      }
      .file-btn mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }
      .b64-grid {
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
      .b64-textarea {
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
      .b64-textarea:focus {
        border-color: var(--mat-sys-primary);
        box-shadow: 0 0 0 1px var(--mat-sys-primary);
      }
      @media (forced-colors: active) {
        .b64-textarea:focus-visible,
        .file-btn:focus-within {
          outline: 2px solid Highlight;
        }
      }
      .err-msg {
        font-size: 0.8rem;
        color: var(--mat-sys-error);
      }
      @media (max-width: 820px) {
        .b64-grid {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
})
export class Base64Codec implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  inputText = signal('');
  action = signal<'encode' | 'decode'>('encode');
  urlSafe = signal(false);
  omitPadding = signal(false);
  copied = signal(false);

  result = computed(() => {
    const raw = this.inputText();
    if (!raw) return { output: '', error: '' };
    try {
      const output =
        this.action() === 'encode'
          ? encodeBase64Utf8(raw, this.urlSafe(), this.omitPadding())
          : decodeBase64Utf8(raw);
      return { output, error: '' };
    } catch {
      return { output: '', error: 'Invalid Base64 string.' };
    }
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'base64-codec');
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
      options: { action: this.action(), urlSafe: this.urlSafe(), omitPadding: this.omitPadding() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.inputText.set(s.input['inputText'] ?? '');
    this.action.set(s.options['action'] ?? 'encode');
    this.urlSafe.set(Boolean(s.options['urlSafe']));
    this.omitPadding.set(Boolean(s.options['omitPadding']));
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      this.action.set('decode');
      this.inputText.set(base64);
    };
    reader.readAsDataURL(file);
    input.value = '';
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
