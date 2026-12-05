import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal } from '../../../shared/browser-utils';
import { formatXml, validateXml } from '../../../core/engines/xml-formatter-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

@Component({
  selector: 'app-xml-formatter',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, CodeEditor],
  template: `
    <div class="tool-surface-inner">
      <div class="xml-toolbar">
        <div class="xml-controls">
          <label class="ctrl-item">
            <span>Indent</span>
            <select class="ctrl-select" [ngModel]="indent()" (ngModelChange)="indent.set(+$event)">
              <option [value]="2">2 spaces</option>
              <option [value]="4">4 spaces</option>
            </select>
          </label>
          <label class="ctrl-check"><input type="checkbox" [ngModel]="compact()" (ngModelChange)="compact.set($event)" /> Minify</label>
        </div>
        <div class="xml-actions">
          <span class="status-pill" [class.err]="!validation().valid">
            {{ validation().valid ? 'Valid XML' : validation().error }}
          </span>
          <button type="button" matButton="outlined" class="mini-btn" (click)="copyOutput()">
            <mat-icon>{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
            <span>{{ copied() ? 'Copied' : 'Copy' }}</span>
          </button>
        </div>
      </div>

      <div class="xml-grid">
        <div class="pane">
          <div class="pane-head"><span>XML Input</span></div>
          <app-code-editor [value]="xmlInput()" (valueChange)="xmlInput.set($event)" language="xml" ariaLabel="XML input" />
        </div>
        <div class="pane">
          <div class="pane-head"><span>Formatted XML</span></div>
          <app-code-editor [value]="formatted()" language="xml" [readOnly]="true" ariaLabel="Formatted XML output" />
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; flex: 1; min-height: 0; }
    .xml-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 8px 12px; border-radius: 8px; background: var(--mat-sys-surface-container); border: 1px solid var(--mat-sys-outline-variant); }
    .xml-controls, .xml-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .ctrl-item { display: inline-flex; align-items: center; gap: 6px; font-size: 0.8rem; font-weight: 600; }
    .ctrl-select { height: 30px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); box-sizing: border-box; outline: none; transition: border-color 0.2s, box-shadow 0.2s; }
    .ctrl-select:focus { border-color: var(--mat-sys-primary); box-shadow: 0 0 0 1px var(--mat-sys-primary); }
    @media (forced-colors: active) { .ctrl-select:focus-visible { outline: 2px solid Highlight; } }
    .ctrl-check { display: inline-flex; align-items: center; gap: 6px; font-size: 0.82rem; cursor: pointer; }
    .status-pill { padding: 2px 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; background: color-mix(in srgb, #16a34a 15%, transparent); color: #16a34a; }
    .status-pill.err { background: color-mix(in srgb, var(--mat-sys-error) 15%, transparent); color: var(--mat-sys-error); }
    .xml-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; flex: 1; min-height: 420px; }
    .pane { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .pane app-code-editor { flex: 1; min-height: 380px; }
    .pane-head { font-size: 0.82rem; font-weight: 600; }
    .mini-btn { height: 28px !important; font-size: 0.76rem !important; }
    @media (max-width: 860px) { .xml-grid { grid-template-columns: 1fr; } }
  `],
})
export class XmlFormatter implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  xmlInput = signal('');
  indent = signal(2);
  compact = signal(false);
  copied = signal(false);

  validation = computed(() => validateXml(this.xmlInput()));
  formatted = computed(() => {
    try {
      return formatXml(this.xmlInput(), { indent: this.indent(), compact: this.compact() });
    } catch {
      return '';
    }
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'xml-formatter');
    this.toolState.connect(
      () => this.readState(),
      (s) => this.restoreState(s),
      this.injector,
    );
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { xmlInput: this.xmlInput() },
      output: {},
      options: { indent: this.indent(), compact: this.compact() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.xmlInput.set(s.input['xmlInput'] ?? '');
    this.indent.set(s.options['indent'] ?? 2);
    this.compact.set(Boolean(s.options['compact']));
  }

  copyOutput(): void {
    copyWithSignal(this.formatted(), this.copied, 1500);
  }
}
