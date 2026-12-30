import { Component, Injector, Input, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { copyWithKeySignal } from '../../../shared/browser-utils';
import {
  bytesToBase64,
  bytesToHex,
  digestBytes,
  hmacSha256Bytes,
} from '../../../core/engines/encoding-hash-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

interface HashRow {
  algorithm: string;
  value: string;
  note?: string;
}

@Component({
  selector: 'app-hash-generator',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, BrowserLimitationBanner],
  template: `
    <div class="wb-tool-shell">
      <div class="hash-banner-strip">
        <app-browser-limitation-banner
          title="Client-Side Hashing"
          summary="Digests are computed locally via Web Crypto API and pure JS — files and text never leave your browser. Avoid MD5/SHA-1 for passwords or security signatures."
        />
      </div>

      <div class="wb-tool-bar">
        <div class="wb-bar-group">
          <div class="wb-seg seg-group">
            <button
              type="button"
              class="wb-seg-btn seg-btn"
              [class.active]="outputFormat() === 'hex'"
              [attr.aria-pressed]="outputFormat() === 'hex'"
              (click)="setFormat('hex')"
            >
              Hex
            </button>
            <button
              type="button"
              class="wb-seg-btn seg-btn"
              [class.active]="outputFormat() === 'base64'"
              [attr.aria-pressed]="outputFormat() === 'base64'"
              (click)="setFormat('base64')"
            >
              Base64
            </button>
          </div>

          @if (outputFormat() === 'hex') {
            <span class="wb-bar-divider"></span>
            <label class="hash-check">
              <input
                type="checkbox"
                [ngModel]="uppercase()"
                (ngModelChange)="uppercase.set($event); recompute()"
              />
              <span>Uppercase Hex</span>
            </label>
          }
        </div>

        <div class="wb-bar-group">
          <label class="wb-ghost-btn wb-ghost-btn--bordered file-btn">
            <mat-icon aria-hidden="true">upload_file</mat-icon>
            <span>{{ fileName() ? fileName() : 'Hash Local File' }}</span>
            <input type="file" hidden (change)="onFileSelected($event)" />
          </label>

          @if (fileName()) {
            <button type="button" class="wb-ghost-btn" (click)="clearFile()">Use Text</button>
          }
        </div>
      </div>

      <div class="wb-tool-scroll">
        @if (!fileName()) {
          <section class="hash-input-section">
            <div class="hash-field">
              <div class="hash-field-head">
                <label for="hash-input-text">Input Text</label>
              </div>
              <textarea
                id="hash-input-text"
                class="hash-textarea"
                rows="4"
                [ngModel]="inputText()"
                (ngModelChange)="inputText.set($event); recompute()"
                placeholder="Enter text to hash..."
                spellcheck="false"
              ></textarea>
            </div>

            <div class="hash-hmac-row">
              <label for="hash-hmac-key">HMAC-SHA256 Secret Key</label>
              <input
                id="hash-hmac-key"
                type="password"
                autocomplete="off"
                class="hash-input"
                [ngModel]="hmacKey()"
                (ngModelChange)="hmacKey.set($event); recompute()"
                placeholder="Optional secret for HMAC-SHA256"
              />
            </div>
          </section>
        }

        <section class="hash-results">
          <div class="wb-pane-header">
            <span class="wb-pane-title">Computed Digests</span>
            <span class="wb-stat">{{ hashes().length }} algorithms · {{ outputFormat() }}</span>
          </div>

          @for (row of hashes(); track row.algorithm) {
            <div class="hash-row">
              <div class="hash-meta">
                <strong>{{ row.algorithm }}</strong>
                @if (row.note) {
                  <span class="warn-note">{{ row.note }}</span>
                }
              </div>
              <code class="hash-val">{{ row.value }}</code>
              <button
                type="button"
                class="wb-ghost-btn wb-ghost-btn--bordered wb-ghost-btn--sm"
                [class.copied]="copiedAlg() === row.algorithm"
                (click)="copyHash(row)"
              >
                <mat-icon aria-hidden="true">{{ copiedAlg() === row.algorithm ? 'check' : 'content_copy' }}</mat-icon>
                <span>{{ copiedAlg() === row.algorithm ? 'Copied' : 'Copy' }}</span>
              </button>
            </div>
          }
        </section>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      flex: 1 1 0;
      min-height: 0;
      height: 100%;
    }
    .hash-banner-strip {
      padding: 8px 14px;
      border-bottom: 1px solid var(--wb-border-subtle);
      flex-shrink: 0;
    }
    .hash-check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.78rem;
      color: var(--mat-sys-on-surface-variant);
      cursor: pointer;
    }
    .hash-check input {
      accent-color: var(--mat-sys-primary);
    }
    .file-btn {
      cursor: pointer;
    }
    .file-btn:focus-within {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: 1px;
    }
    .hash-input-section {
      display: flex;
      flex-direction: column;
      border-bottom: 1px solid var(--wb-border-subtle);
    }
    .hash-field {
      display: flex;
      flex-direction: column;
    }
    .hash-field-head {
      padding: 8px 14px;
      border-bottom: 1px solid var(--wb-border-subtle);
      background: var(--mat-sys-surface-container-low);
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--mat-sys-on-surface-variant);
    }
    .hash-textarea {
      width: 100%;
      box-sizing: border-box;
      min-height: 112px;
      padding: 12px 14px;
      border: none;
      background: var(--mat-sys-surface);
      color: var(--mat-sys-on-surface);
      font-family: var(--font-mono);
      font-size: 0.85rem;
      line-height: 1.55;
      resize: vertical;
      outline: none;
    }
    .hash-hmac-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 14px;
      border-top: 1px solid var(--wb-border-subtle);
      background: var(--mat-sys-surface-container-low);
      flex-wrap: wrap;
    }
    .hash-hmac-row label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--mat-sys-on-surface-variant);
      white-space: nowrap;
    }
    .hash-input {
      flex: 1;
      min-width: 220px;
      height: 32px;
      padding: 0 10px;
      border-radius: 6px;
      border: 1px solid var(--wb-border-subtle);
      background: var(--mat-sys-surface);
      color: var(--mat-sys-on-surface);
      font-family: var(--font-mono);
      font-size: 0.8rem;
      box-sizing: border-box;
      outline: none;
    }
    .hash-input:focus {
      border-color: var(--mat-sys-primary);
    }
    .hash-results {
      display: flex;
      flex-direction: column;
    }
    .hash-row {
      display: grid;
      grid-template-columns: 168px minmax(0, 1fr) auto;
      gap: 12px;
      align-items: center;
      padding: 12px 14px;
      border-bottom: 1px solid var(--wb-border-subtle);
    }
    .hash-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 0.82rem;
    }
    .warn-note {
      font-size: 0.72rem;
      color: var(--mat-sys-on-surface-variant);
    }
    .hash-val {
      font-family: var(--font-mono);
      font-size: 0.8rem;
      color: var(--mat-sys-on-surface);
      word-break: break-all;
      font-variant-numeric: tabular-nums;
    }
    @media (forced-colors: active) {
      .hash-textarea:focus-visible,
      .hash-input:focus-visible { outline: 2px solid Highlight; }
    }
    @media (max-width: 780px) {
      .hash-row { grid-template-columns: 1fr; gap: 6px; }
    }
  `],
})
export class HashGenerator implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  inputText = signal('Workbench');
  hmacKey = signal('');
  outputFormat = signal<'hex' | 'base64'>('hex');
  uppercase = signal(false);
  fileName = signal('');
  private fileBytes: Uint8Array | null = null;
  hashes = signal<HashRow[]>([]);
  copiedAlg = signal<string | null>(null);

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'hash-generator');
    this.toolState.connect(() => this.readState(), (s) => this.restoreState(s), this.injector);
    void this.recompute();
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { inputText: this.inputText(), hmacKey: this.hmacKey() },
      output: {},
      options: { outputFormat: this.outputFormat(), uppercase: this.uppercase() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.inputText.set(s.input['inputText'] ?? 'Workbench');
    this.hmacKey.set(s.input['hmacKey'] ?? '');
    this.outputFormat.set(s.options['outputFormat'] ?? 'hex');
    this.uppercase.set(Boolean(s.options['uppercase']));
  }

  setFormat(fmt: 'hex' | 'base64'): void {
    this.outputFormat.set(fmt);
    void this.recompute();
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.fileName.set(file.name);
    this.fileBytes = new Uint8Array(await file.arrayBuffer());
    await this.recompute();
    input.value = '';
  }

  clearFile(): void {
    this.fileName.set('');
    this.fileBytes = null;
    void this.recompute();
  }

  async recompute(): Promise<void> {
    const bytes = this.fileBytes ?? new TextEncoder().encode(this.inputText());
    const fmt = (b: Uint8Array) =>
      this.outputFormat() === 'base64' ? bytesToBase64(b) : bytesToHex(b, this.uppercase());

    const algs: Array<{ alg: 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'; note?: string }> = [
      { alg: 'MD5', note: 'Legacy checksum only' },
      { alg: 'SHA-1', note: 'Legacy only' },
      { alg: 'SHA-256' },
      { alg: 'SHA-384' },
      { alg: 'SHA-512' },
    ];

    const rows: HashRow[] = [];
    for (const item of algs) {
      const digest = await digestBytes(item.alg, bytes);
      rows.push({ algorithm: item.alg, value: fmt(digest), note: item.note });
    }

    if (!this.fileBytes && this.hmacKey().trim()) {
      const hmac = await hmacSha256Bytes(new TextEncoder().encode(this.hmacKey()), bytes);
      rows.push({ algorithm: 'HMAC-SHA256', value: fmt(hmac) });
    }

    this.hashes.set(rows);
  }

  copyHash(row: HashRow): void {
    copyWithKeySignal(row.value, row.algorithm, this.copiedAlg, 1500);
  }
}

