import { Component, Injector, Input, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal } from '../../../shared/browser-utils';
import {
  generateRandomString,
  generateSampleDataset,
  type RandomFieldKind,
  type RandomFieldSpec,
  type RandomOutputFormat,
  type RandomScalarKind,
} from '../../../core/engines/random-data-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

@Component({
  selector: 'app-random-data-generator',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, CodeEditor],
  template: `
    <div class="tool-surface-inner">
      <div class="rdg-topbar">
        <div class="seg-group">
          <button type="button" class="seg-btn" [class.active]="mode() === 'dataset'" (click)="mode.set('dataset')">Sample Dataset (JSON / CSV / SQL)</button>
          <button type="button" class="seg-btn" [class.active]="mode() === 'tokens'" (click)="mode.set('tokens')">Random Strings &amp; Tokens</button>
        </div>

        <div class="rdg-actions">
          <button type="button" matButton="filled" (click)="regenerate()">
            <mat-icon>casino</mat-icon> Generate
          </button>
          <button type="button" matButton="outlined" (click)="copyResult()">
            <mat-icon>{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
            <span>{{ copied() ? 'Copied' : 'Copy' }}</span>
          </button>
        </div>
      </div>

      @if (mode() === 'dataset') {
        <div class="rdg-card">
          <div class="ds-controls">
            <label class="field">
              <span>Rows (1–500)</span>
              <input type="number" min="1" max="500" class="rdg-input" [ngModel]="rowCount()" (ngModelChange)="rowCount.set(+$event || 10)" />
            </label>
            <label class="field">
              <span>Output Format</span>
              <select class="rdg-input" [ngModel]="outputFormat()" (ngModelChange)="outputFormat.set($event); regenerate()">
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
                <option value="sql">SQL INSERT</option>
              </select>
            </label>
            @if (outputFormat() === 'sql') {
              <label class="field">
                <span>Table Name</span>
                <input type="text" class="rdg-input" [ngModel]="tableName()" (ngModelChange)="tableName.set($event)" />
              </label>
            }
            <button type="button" matButton="outlined" (click)="addField()">+ Add Field</button>
          </div>

          <div class="fields-list">
            @for (f of fields(); track $index; let i = $index) {
              <div class="field-row">
                <input class="rdg-input" [ngModel]="f.name" (ngModelChange)="updateField(i, { name: $event })" placeholder="Field name" />
                <select class="rdg-input" [ngModel]="f.kind" (ngModelChange)="updateField(i, { kind: $event })">
                  @for (k of fieldKinds; track k.id) {
                    <option [value]="k.id">{{ k.label }}</option>
                  }
                </select>
                @if (f.kind === 'integer' || f.kind === 'decimal') {
                  <input type="number" class="rdg-input" [ngModel]="f.min ?? 1" (ngModelChange)="updateField(i, { min: +$event })" placeholder="Min" />
                  <input type="number" class="rdg-input" [ngModel]="f.max ?? 1000" (ngModelChange)="updateField(i, { max: +$event })" placeholder="Max" />
                } @else if (f.kind === 'statusEnum') {
                  <input class="rdg-input span-2" [ngModel]="f.enumValues ?? 'active,pending,archived'" (ngModelChange)="updateField(i, { enumValues: $event })" placeholder="Comma-separated values" />
                } @else if (f.kind === 'array') {
                  <select class="rdg-input" [ngModel]="f.arrayItemKind ?? 'slug'" (ngModelChange)="updateField(i, { arrayItemKind: $event })" aria-label="Array item type">
                    @for (k of arrayItemKinds; track k.id) {
                      <option [value]="k.id">{{ k.label }}</option>
                    }
                  </select>
                  <input type="number" min="0" max="20" class="rdg-input" [ngModel]="f.arrayLength ?? 3" (ngModelChange)="updateField(i, { arrayLength: +$event })" placeholder="Items" aria-label="Array item count" title="Items per array (0–20)" />
                } @else {
                  <div class="span-2"></div>
                }
                <button type="button" class="del-btn" (click)="removeField(i)" aria-label="Remove field">
                  <mat-icon>delete_outline</mat-icon>
                </button>
              </div>
            }
          </div>
        </div>
      } @else {
        <div class="rdg-card">
          <div class="ds-controls">
            <label class="field">
              <span>Length</span>
              <input type="number" min="4" max="256" class="rdg-input" [ngModel]="tokenLength()" (ngModelChange)="tokenLength.set(+$event || 24)" />
            </label>
            <label class="field">
              <span>Count</span>
              <input type="number" min="1" max="100" class="rdg-input" [ngModel]="tokenCount()" (ngModelChange)="tokenCount.set(+$event || 10)" />
            </label>
            <label class="chk"><input type="checkbox" [ngModel]="useUpper()" (ngModelChange)="useUpper.set($event)" /> A–Z</label>
            <label class="chk"><input type="checkbox" [ngModel]="useLower()" (ngModelChange)="useLower.set($event)" /> a–z</label>
            <label class="chk"><input type="checkbox" [ngModel]="useDigits()" (ngModelChange)="useDigits.set($event)" /> 0–9</label>
            <label class="chk"><input type="checkbox" [ngModel]="useSymbols()" (ngModelChange)="useSymbols.set($event)" /> Symbols</label>
          </div>
        </div>
      }

      <div class="editor-box">
        <app-code-editor
          [value]="output()"
          [language]="mode() === 'tokens' ? 'plaintext' : outputFormat() === 'json' ? 'json' : outputFormat() === 'sql' ? 'sql' : 'plaintext'"
          [readOnly]="true"
          ariaLabel="Generated random data"
        />
      </div>
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; flex: 1; min-height: 0; }
    .rdg-topbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 8px 12px; border-radius: 8px; background: var(--mat-sys-surface-container); border: 1px solid var(--mat-sys-outline-variant); }
    .seg-group { display: inline-flex; border: 1px solid var(--mat-sys-outline-variant); border-radius: 6px; overflow: hidden; }
    .seg-btn { border: none; background: transparent; color: var(--mat-sys-on-surface-variant); padding: 5px 12px; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
    .seg-btn:focus-visible { outline: 2px solid var(--mat-sys-primary); outline-offset: -2px; }
    .seg-btn.active { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); }
    .rdg-actions { display: flex; gap: 8px; }
    .rdg-card { padding: 12px; border-radius: 8px; background: var(--mat-sys-surface-container); border: 1px solid var(--mat-sys-outline-variant); display: flex; flex-direction: column; gap: 10px; }
    .ds-controls { display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap; }
    .field { display: flex; flex-direction: column; gap: 4px; font-size: 0.76rem; font-weight: 600; color: var(--mat-sys-on-surface-variant); min-width: 0; }
    .rdg-input { width: 100%; min-width: 0; box-sizing: border-box; height: 32px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); font-size: 0.82rem; outline: none; transition: border-color 0.2s, box-shadow 0.2s; }
    .rdg-input:focus { border-color: var(--mat-sys-primary); box-shadow: 0 0 0 1px var(--mat-sys-primary); }
    @media (forced-colors: active) { .rdg-input:focus-visible { outline: 2px solid Highlight; } }
    .fields-list { display: flex; flex-direction: column; gap: 6px; }
    .field-row { display: grid; grid-template-columns: minmax(0, 1fr) 160px 90px 90px 32px; gap: 8px; align-items: center; }
    .span-2 { grid-column: span 2; min-width: 0; }
    .chk { display: inline-flex; align-items: center; gap: 6px; font-size: 0.82rem; cursor: pointer; }
    .del-btn { border: none; background: transparent; color: var(--mat-sys-on-surface-variant); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; border-radius: 4px; }
    .del-btn:hover { color: var(--mat-sys-error); }
    .del-btn:focus-visible { outline: 2px solid var(--mat-sys-primary); outline-offset: 1px; }
    .editor-box { flex: 1; min-height: 320px; display: flex; flex-direction: column; }
    .editor-box app-code-editor { flex: 1; }
    @media (max-width: 780px) { .field-row { grid-template-columns: 1fr 1fr; } }
  `],
})
export class RandomDataGenerator implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  readonly arrayItemKinds: Array<{ id: RandomScalarKind; label: string }> = [
    { id: 'uuid', label: 'UUID' },
    { id: 'fullName', label: 'Full Name' },
    { id: 'email', label: 'Email' },
    { id: 'integer', label: 'Integer' },
    { id: 'decimal', label: 'Decimal' },
    { id: 'boolean', label: 'Boolean' },
    { id: 'isoDate', label: 'ISO Date' },
    { id: 'statusEnum', label: 'Enum' },
    { id: 'phone', label: 'Phone' },
    { id: 'slug', label: 'Slug' },
  ];

  readonly fieldKinds: Array<{ id: RandomFieldKind; label: string }> = [
    ...this.arrayItemKinds,
    { id: 'array', label: 'Array / List' },
  ];

  mode = signal<'dataset' | 'tokens'>('dataset');
  rowCount = signal(10);
  outputFormat = signal<RandomOutputFormat>('json');
  tableName = signal('Users');
  fields = signal<RandomFieldSpec[]>([
    { name: 'id', kind: 'uuid' },
    { name: 'name', kind: 'fullName' },
    { name: 'email', kind: 'email' },
    { name: 'age', kind: 'integer', min: 18, max: 65 },
    { name: 'status', kind: 'statusEnum', enumValues: 'active,pending,invited' },
    { name: 'tags', kind: 'array', arrayItemKind: 'slug', arrayLength: 3 },
  ]);

  tokenLength = signal(24);
  tokenCount = signal(10);
  useUpper = signal(true);
  useLower = signal(true);
  useDigits = signal(true);
  useSymbols = signal(false);

  output = signal('');
  copied = signal(false);

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'random-data-generator');
    this.toolState.connect(() => this.readState(), (s) => this.restoreState(s), this.injector);
    this.regenerate();
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { fields: this.fields(), tableName: this.tableName(), rowCount: this.rowCount() },
      output: {},
      options: {
        mode: this.mode(),
        outputFormat: this.outputFormat(),
        tokenLength: this.tokenLength(),
        tokenCount: this.tokenCount(),
        useUpper: this.useUpper(),
        useLower: this.useLower(),
        useDigits: this.useDigits(),
        useSymbols: this.useSymbols(),
      },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    if (Array.isArray(s.input['fields'])) this.fields.set(s.input['fields']);
    this.tableName.set(s.input['tableName'] ?? 'Users');
    this.rowCount.set(s.input['rowCount'] ?? 10);
    this.mode.set(s.options['mode'] ?? 'dataset');
    this.outputFormat.set((s.options['outputFormat'] as RandomOutputFormat) ?? 'json');
    this.tokenLength.set(s.options['tokenLength'] ?? 24);
    this.tokenCount.set(s.options['tokenCount'] ?? 10);
    this.useUpper.set(s.options['useUpper'] ?? true);
    this.useLower.set(s.options['useLower'] ?? true);
    this.useDigits.set(s.options['useDigits'] ?? true);
    this.useSymbols.set(s.options['useSymbols'] ?? false);
  }

  addField(): void {
    this.fields.update((list) => [...list, { name: `field${list.length + 1}`, kind: 'slug' }]);
  }

  removeField(index: number): void {
    this.fields.update((list) => list.filter((_, i) => i !== index));
  }

  updateField(index: number, patch: Partial<RandomFieldSpec>): void {
    this.fields.update((list) => list.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  }

  regenerate(): void {
    if (this.mode() === 'dataset') {
      this.output.set(
        generateSampleDataset(this.fields(), this.rowCount(), this.outputFormat(), this.tableName() || 'SampleRecords'),
      );
    } else {
      const count = Math.max(1, Math.min(this.tokenCount(), 100));
      const lines = Array.from({ length: count }, () =>
        generateRandomString(this.tokenLength(), {
          upper: this.useUpper(),
          lower: this.useLower(),
          digits: this.useDigits(),
          symbols: this.useSymbols(),
        }),
      );
      this.output.set(lines.join('\n'));
    }
  }

  copyResult(): void {
    copyWithSignal(this.output(), this.copied, 1500);
  }
}

