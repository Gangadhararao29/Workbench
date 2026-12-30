import { Component, Injector, Input, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { copyWithSignal } from '../../../shared/browser-utils';
import { decodeBase64Utf8, encodeBase64Utf8 } from '../../../core/engines/encoding-hash-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

@Component({
  selector: 'app-base64-codec',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="wb-tool-shell">
      <div class="wb-tool-bar b64-toolbar">
        <div class="wb-bar-group">
          <div class="wb-seg" role="group" aria-label="Base64 conversion direction">
            <button
              type="button"
              class="wb-seg-btn"
              [class.active]="action() === 'encode'"
              [attr.aria-pressed]="action() === 'encode'"
              (click)="setAction('encode')"
              matTooltip="Encode UTF-8 text into Base64"
            >
              <span>Text &rarr; Base64</span>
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
              matTooltip="Decode Base64 back into UTF-8 text"
            >
              <span>Base64 &rarr; Text</span>
            </button>
          </div>

          @if (action() === 'encode') {
            <span class="wb-bar-divider"></span>
            <label class="b64-check">
              <input type="checkbox" [ngModel]="urlSafe()" (ngModelChange)="urlSafe.set($event)" />
              <span>URL-safe (- / _)</span>
            </label>
            <label class="b64-check">
              <input
                type="checkbox"
                [ngModel]="omitPadding()"
                (ngModelChange)="omitPadding.set($event)"
              />
              <span>Omit = padding</span>
            </label>
          }
        </div>

        <div class="wb-bar-group">
          @if (fileError()) {
            <span class="wb-stat wb-stat--err" role="alert">{{ fileError() }}</span>
          }
          <label class="wb-ghost-btn wb-ghost-btn--bordered file-btn" for="base64-file-input">
            <mat-icon>attach_file</mat-icon>
            <span>Load File</span>
            <input id="base64-file-input" class="file-input" type="file" (change)="onFileSelected($event)" />
          </label>
        </div>
      </div>

      <div class="wb-split wb-split--stacked b64-split">
        <div class="wb-pane">
          <div class="wb-pane-header">
            <span class="wb-pane-title">{{
              action() === 'encode' ? 'Plain UTF-8 Text' : 'Base64 / Base64URL Input'
            }}</span>
            <div class="wb-pane-right">
              <span class="wb-stat">{{ inputText().length }} chars</span>
            </div>
          </div>
          <div class="wb-pane-body">
            <textarea
              class="b64-textarea"
              [ngModel]="inputText()"
              (ngModelChange)="setInputText($event)"
              placeholder="Paste text or Base64..."
              aria-label="Base64 input"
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
              class="b64-textarea"
              [value]="result().output"
              readonly
              aria-label="Base64 output"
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
      .b64-check {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--mat-sys-on-surface-variant);
        cursor: pointer;
        user-select: none;
      }
      .b64-check input {
        accent-color: var(--mat-sys-primary);
      }
      .file-btn {
        position: relative;
        cursor: pointer;
      }
      .file-btn:focus-within {
        border-color: var(--mat-sys-primary);
      }
      .file-input {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      .b64-textarea {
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
      .b64-textarea::placeholder {
        color: var(--mat-sys-on-surface-variant);
        opacity: 0.6;
      }
      @media (forced-colors: active) {
        .b64-textarea:focus-visible,
        .file-btn:focus-within {
          outline: 2px solid Highlight;
        }
      }
    `,
  ],
})
export class Base64Codec implements OnInit, OnDestroy {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  inputText = signal('');
  action = signal<'encode' | 'decode'>('encode');
  urlSafe = signal(false);
  omitPadding = signal(false);
  copied = signal(false);
  fileError = signal('');
  private fileOutputBase64 = signal<string | null>(null);
  private activeFileReader: FileReader | null = null;

  result = computed(() => {
    const raw = this.inputText();
    const fileOutput = this.fileOutputBase64();
    if (fileOutput !== null && this.action() === 'encode') {
      let output = fileOutput;
      if (this.urlSafe()) output = output.replace(/\+/g, '-').replace(/\//g, '_');
      if (this.omitPadding()) output = output.replace(/=+$/, '');
      return { output, error: '' };
    }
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

  ngOnDestroy(): void {
    const reader = this.activeFileReader;
    this.activeFileReader = null;
    reader?.abort();
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { inputText: this.inputText() },
      output: {},
      options: { action: this.action(), urlSafe: this.urlSafe(), omitPadding: this.omitPadding() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.inputText.set(typeof s.input['inputText'] === 'string' ? s.input['inputText'] : '');
    this.action.set(s.options['action'] === 'decode' ? 'decode' : 'encode');
    this.urlSafe.set(s.options['urlSafe'] === true);
    this.omitPadding.set(s.options['omitPadding'] === true);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const previousReader = this.activeFileReader;
    this.activeFileReader = null;
    previousReader?.abort();
    this.fileError.set('');
    this.fileOutputBase64.set(null);
    input.value = '';
    if (file.size > MAX_FILE_BYTES) {
      this.fileError.set('Choose a file that is 10 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    this.activeFileReader = reader;
    reader.onload = () => {
      if (this.activeFileReader !== reader) return;
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const separator = dataUrl.indexOf(',');
      if (separator < 0) {
        this.fileError.set('Could not encode the selected file.');
        this.activeFileReader = null;
        return;
      }
      const base64 = dataUrl.slice(separator + 1);
      this.action.set('encode');
      this.inputText.set('');
      this.fileOutputBase64.set(base64);
      this.activeFileReader = null;
      this.toolState?.save(this.readState());
    };
    reader.onerror = () => {
      if (this.activeFileReader !== reader) return;
      this.fileError.set('Could not read the selected file.');
      this.activeFileReader = null;
    };
    try {
      reader.readAsDataURL(file);
    } catch {
      if (this.activeFileReader === reader) {
        this.fileError.set('Could not read the selected file.');
        this.activeFileReader = null;
      }
    }
  }

  setAction(next: 'encode' | 'decode'): void {
    if (this.action() === next) return;
    const out = this.result().output;
    if (out) {
      this.inputText.set(out);
    }
    this.fileOutputBase64.set(null);
    this.action.set(next);
  }

  setInputText(value: string): void {
    this.fileOutputBase64.set(null);
    this.fileError.set('');
    this.inputText.set(value);
  }

  swap(): void {
    this.setAction(this.action() === 'encode' ? 'decode' : 'encode');
  }

  copyResult(): void {
    copyWithSignal(this.result().output, this.copied, 1500);
  }
}
