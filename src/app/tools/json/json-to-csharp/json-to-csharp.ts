import { Component, Input, OnInit, computed, effect, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InstanceService } from '../../../core/tool/tool-instance';
import {
  convertJsonToCsharp,
  type JsonToCsharpOutputMode,
} from '../../../core/engines/json-csharp-engine';
import { formatJson } from '../../../core/engines/json-engine';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal, downloadTextFile } from '../../../shared/browser-utils';
import { ToolState } from '../../../core/tool/tool-state';
import { defaultToolStateFor } from '../../../core/tool/tool-state-defaults';

const DEFAULT_STATE = defaultToolStateFor('json-to-csharp')!;

const SAMPLE_LIST_JSON = JSON.stringify(
  [
    { id: 1, name: 'John' },
    { id: 2, name: 'David' },
  ],
  null,
  2,
);

@Component({
  selector: 'app-json-to-csharp',
  standalone: true,
  imports: [MatIconModule, MatButtonModule, MatTooltipModule, CodeEditor],
  templateUrl: './json-to-csharp.html',
  styleUrls: ['./json-to-csharp.css'],
})
export class JsonToCsharp implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private toolState = signal<ToolState | null>(null);
  private conversionSeq = 0;
  private lastSignature = '';

  input = computed(() => this.toolState()?.state().input['document'] ?? DEFAULT_STATE.input['document']);
  result = computed(() => this.toolState()?.state().output['document'] ?? '');
  options = computed(() => this.toolState()?.state().options ?? DEFAULT_STATE.options);
  outputMode = computed<JsonToCsharpOutputMode>(
    () => (this.options()['outputMode'] as JsonToCsharpOutputMode) || 'schema',
  );
  outputLabel = computed(() => {
    switch (this.outputMode()) {
      case 'data':
        return 'C# Data Output';
      case 'both':
        return 'C# Schema & Data Output';
      case 'schema':
      default:
        return 'C# Output';
    }
  });
  copied = signal(false);

  constructor(private instanceService: InstanceService) {
    effect(() => {
      if (!this.toolState()) return;
      const curInput = this.input();
      const cfg = this.options();
      const sig = `${curInput}::${JSON.stringify(cfg)}`;
      if (sig === this.lastSignature) return;
      this.lastSignature = sig;
      void this.runConversion(curInput, cfg);
    });
  }

  ngOnInit(): void {
    this.toolState.set(new ToolState(this.instanceService, this.instanceId));
  }

  setOutputMode(mode: JsonToCsharpOutputMode): void {
    if (this.outputMode() === mode) return;
    this.toolState()?.updateOptions({ outputMode: mode });
  }

  onInputChange(value: string): void {
    this.toolState()?.updateInput({ document: value });
  }

  loadExample(): void {
    this.toolState()?.updateInput({ document: SAMPLE_LIST_JSON });
    if ((this.options()['rootName'] || 'Root') === 'Root') {
      this.toolState()?.updateOptions({ rootName: 'User' });
    }
  }

  formatInput(): void {
    const raw = this.input().trim();
    if (!raw) return;
    try {
      this.toolState()?.updateInput({ document: formatJson(raw, { indent: 2 }) });
    } catch (error) {
      this.toolState()?.updateOutput({ document: `Invalid JSON: ${(error as Error).message}` });
    }
  }

  clear(): void {
    this.lastSignature = '::' + JSON.stringify(this.options());
    this.toolState()?.updateInput({ document: '' });
    this.toolState()?.updateOutput({ document: '' });
  }

  copyResult(): void {
    copyWithSignal(this.result(), this.copied, 1500);
  }

  downloadResult(): void {
    const content = this.result();
    if (!content) return;
    const baseName = (this.options()['rootName'] || 'Model').trim() || 'Model';
    downloadTextFile(content, `${baseName}.cs`, 'text/plain;charset=utf-8');
  }

  async convert(): Promise<void> {
    await this.runConversion(this.input(), this.options());
  }

  private async runConversion(rawInput: string, cfg: Record<string, any>): Promise<void> {
    const seq = ++this.conversionSeq;
    const raw = rawInput.trim();
    if (!raw) {
      this.toolState()?.updateOutput({ document: '' });
      return;
    }

    try {
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== 'object') {
        if (seq === this.conversionSeq) {
          this.toolState()?.updateOutput({
            document: 'The root JSON value must be an object or array.',
          });
        }
        return;
      }

      const rootName = cfg['rootName'] || 'Root';
      const namespace = cfg['namespace'] || 'Workbench.Models';
      const arrayType = cfg['arrayType'] === 'array' ? 'array' : 'list';
      const outputMode: JsonToCsharpOutputMode = cfg['outputMode'] || 'schema';
      const variableName = typeof cfg['variableName'] === 'string' ? cfg['variableName'] : '';
      const useVar = cfg['useVar'] ?? true;

      const output = await convertJsonToCsharp(
        { rootName, namespace, arrayType, outputMode, variableName, useVar },
        raw,
      );
      if (seq === this.conversionSeq) {
        this.toolState()?.updateOutput({ document: output });
      }
    } catch (error) {
      if (seq === this.conversionSeq) {
        this.toolState()?.updateOutput({ document: `Invalid JSON: ${(error as Error).message}` });
      }
    }
  }
}
