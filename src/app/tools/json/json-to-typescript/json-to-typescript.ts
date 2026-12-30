import { Component, Input, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InstanceService } from '../../../core/tool/tool-instance';
import { convertJsonToTypescript } from '../../../core/engines/json-typescript-engine';
import { formatJson } from '../../../core/engines/json-engine';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal, formatBytes } from '../../../shared/browser-utils';
import { ToolState } from '../../../core/tool/tool-state';
import { defaultToolStateFor } from '../../../core/tool/tool-state-defaults';

const DEFAULT_STATE = defaultToolStateFor('json-to-typescript')!;

@Component({
  selector: 'app-json-to-typescript',
  standalone: true,
  imports: [MatIconModule, MatButtonModule, MatTooltipModule, CodeEditor],
  templateUrl: './json-to-typescript.html',
  styleUrls: ['./json-to-typescript.css']
})
export class JsonToTypescript implements OnInit, OnDestroy {
  @Input({ required: true }) instanceId!: string;
  private toolState = signal<ToolState | null>(null);
  private conversionSeq = 0;
  private destroyed = false;
  input = computed(() => this.toolState()?.state().input['document'] ?? DEFAULT_STATE.input['document']);
  result = computed(() => this.toolState()?.state().output['document'] ?? '');
  copied = signal(false);
  readonly formatBytes = formatBytes;

  stats = computed(() => {
    const inText = this.input();
    const outText = this.result();
    if (!inText && !outText) return null;
    return {
      inBytes: new Blob([inText]).size,
      outBytes: new Blob([outText]).size,
      inLines: inText ? inText.split('\n').length : 0,
      outLines: outText ? outText.split('\n').length : 0,
    };
  });

  copyResult() {
    copyWithSignal(this.result(), this.copied, 1500);
  }

  constructor(private instanceService: InstanceService) {}

  ngOnInit(): void {
    this.toolState.set(new ToolState(this.instanceService, this.instanceId));
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.conversionSeq++;
  }

  options = computed(() => this.toolState()?.state().options ?? DEFAULT_STATE.options);

  onInputChange(value: string): void {
    this.conversionSeq++;
    this.toolState()?.updateInput({ document: value });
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
    this.conversionSeq++;
    this.toolState()?.updateInput({ document: '' });
    this.toolState()?.updateOutput({ document: '' });
  }

  async convert() {
    const seq = ++this.conversionSeq;
    try {
      const raw = this.input().trim();
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== 'object') {
        if (!this.destroyed && seq === this.conversionSeq) {
          this.toolState()?.updateOutput({ document: 'The root JSON value must be an object or array.' });
        }
        return;
      }
      const output = await convertJsonToTypescript(
        this.options()['rootName'] || 'Root',
        raw,
        this.options()['outputType'] === 'type',
      );
      if (!this.destroyed && seq === this.conversionSeq) {
        this.toolState()?.updateOutput({ document: output });
      }
    } catch (error) {
      if (!this.destroyed && seq === this.conversionSeq) {
        this.toolState()?.updateOutput({ document: `Invalid JSON: ${(error as Error).message}` });
      }
    }
  }
}
