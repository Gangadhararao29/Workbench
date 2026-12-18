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
  templateUrl: './random-data-generator.html',
  styleUrls: ['./random-data-generator.css'],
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
    this.toolState.connect(
      () => this.readState(),
      (s) => this.restoreState(s),
      this.injector,
    );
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
        generateSampleDataset(
          this.fields(),
          this.rowCount(),
          this.outputFormat(),
          this.tableName() || 'SampleRecords',
        ),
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
