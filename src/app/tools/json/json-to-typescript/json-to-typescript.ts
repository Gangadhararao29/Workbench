import { Component, Input, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InstanceService } from '../../../core/tool/tool-instance';
import { convertJsonToTypescript } from '../../../core/engines/json-typescript-engine';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal } from '../../../shared/browser-utils';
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
