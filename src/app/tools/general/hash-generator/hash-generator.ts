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
    <div class="tool-surface-inner">
      <app-browser-limitation-banner
        title="Client-Side Hashing"
        summary="Digests are computed locally via Web Crypto API and pure JS — files and text never leave your browser. Avoid MD5/SHA-1 for passwords or security signatures."
      />

      <div class="hash-controls">
        <div class="seg-group">
          <button type="button" class="seg-btn" [class.active]="outputFormat() === 'hex'" (click)="setFormat('hex')">Hex</button>
          <button type="button" class="seg-btn" [class.active]="outputFormat() === 'base64'" (click)="setFormat('base64')">Base64</button>
        </div>

        @if (outputFormat() === 'hex') {
          <label class="hash-check">
            <input type="checkbox" [ngModel]="uppercase()" (ngModelChange)="uppercase.set($event); recompute()" />
            <span>Uppercase Hex</span>
          </label>
        }

        <label class="file-btn">
          <mat-icon>upload_file</mat-icon>
          <span>Hash Local File{{ fileName() ? ': ' + fileName() : '' }}</span>
          <input type="file" hidden (change)="onFileSelected($event)" />
        </label>

        @if (fileName()) {
          <button type="button" matButton="outlined" (click)="clearFile()">Use Text Input</button>
        }
      </div>

      @if (!fileName()) {
        <div class="hash-inputs">
          <div class="field">
            <label>Input Text</label>
            <textarea class="hash-textarea" rows="5" [ngModel]="inputText()" (ngModelChange)="inputText.set($event); recompute()" placeholder="Enter text to hash..."></textarea>
          </div>
          <div class="field">
            <label>Optional HMAC-SHA256 Secret Key</label>
            <input type="text" class="hash-input" [ngModel]="hmacKey()" (ngModelChange)="hmacKey.set($event); recompute()" placeholder="Leave blank or enter secret for HMAC-SHA256" />
          </div>
        </div>
      }

      <div class="hash-results">
        @for (row of hashes(); track row.algorithm) {
          <div class="hash-row">
            <div class="hash-meta">
              <strong>{{ row.algorithm }}</strong>
              @if (row.note) {
                <span class="warn-note">{{ row.note }}</span>
              }
            </div>
            <code class="hash-val">{{ row.value }}</code>
            <button type="button" matButton="outlined" class="btn-copy btn-copy--sm" [class.copied]="copiedAlg() === row.algorithm" (click)="copyHash(row)">
              <mat-icon aria-hidden="true">{{ copiedAlg() === row.algorithm ? 'check' : 'content_copy' }}</mat-icon>
              <span>{{ copiedAlg() === row.algorithm ? 'Copied' : 'Copy' }}</span>
            </button>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; flex: 1; }
    .hash-controls { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 12px; border-radius: 8px; background: var(--mat-sys-surface-container); border: 1px solid var(--mat-sys-outline-variant); }
    .seg-group { display: inline-flex; border: 1px solid var(--mat-sys-outline-variant); border-radius: 6px; overflow: hidden; }
    .seg-btn { border: none; background: transparent; color: var(--mat-sys-on-surface-variant); padding: 5px 12px; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
    .seg-btn:focus-visible { outline: 2px solid var(--mat-sys-primary); outline-offset: -2px; }
    .seg-btn.active { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); }
    .hash-check { display: inline-flex; align-items: center; gap: 6px; font-size: 0.82rem; cursor: pointer; }
    .file-btn { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 6px; border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface); font-size: 0.8rem; cursor: pointer; transition: border-color 0.2s, color 0.2s, box-shadow 0.2s; }
    .file-btn:hover { border-color: var(--mat-sys-primary); color: var(--mat-sys-primary); }
    .file-btn:focus-within { border-color: var(--mat-sys-primary); box-shadow: 0 0 0 1px var(--mat-sys-primary); }
    .file-btn mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .hash-inputs { display: flex; flex-direction: column; gap: 8px; }
    .field { display: flex; flex-direction: column; gap: 4px; font-size: 0.8rem; font-weight: 600; color: var(--mat-sys-on-surface-variant); min-width: 0; }
    .hash-textarea, .hash-input { width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); font-family: 'Roboto Mono', monospace; font-size: 0.84rem; outline: none; transition: border-color 0.2s, box-shadow 0.2s; }
    .hash-textarea:focus, .hash-input:focus { border-color: var(--mat-sys-primary); box-shadow: 0 0 0 1px var(--mat-sys-primary); }
    @media (forced-colors: active) { .hash-textarea:focus-visible, .hash-input:focus-visible, .file-btn:focus-within { outline: 2px solid Highlight; } }
    .hash-results { display: flex; flex-direction: column; gap: 8px; }
    .hash-row { display: grid; grid-template-columns: 160px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 8px; background: var(--mat-sys-surface-container); border: 1px solid var(--mat-sys-outline-variant); }
    .hash-meta { display: flex; flex-direction: column; gap: 2px; font-size: 0.82rem; }
    .warn-note { font-size: 0.7rem; color: #d97706; }
    .hash-val { font-family: 'Roboto Mono', monospace; font-size: 0.8rem; word-break: break-all; }
    @media (max-width: 780px) { .hash-row { grid-template-columns: 1fr; } }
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

