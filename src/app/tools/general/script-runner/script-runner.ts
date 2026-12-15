import { Component, DoCheck, Input, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { runScript, ScriptRunOptions } from '../../../core/engines/script-engine';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import { ActiveOperationsService } from '../../../core/active-operations.service';

export type RunnerStatus = 'idle' | 'running' | 'success' | 'error' | 'cancelled' | 'imported';

const DEFAULT_SCRIPT =
  'const id = inputs.todoId || 1;\nconsole.log("Fetching todo", id);\nconst res = await fetch("https://jsonplaceholder.typicode.com/todos/" + id);\nif (!res.ok) throw new Error("HTTP error! status: " + res.status);\nconst data = await res.json();\nreturn {\n  success: true,\n  title: data.title,\n  completed: data.completed\n};';

const DEFAULT_INPUTS = '{\n  "todoId": 1\n}';
const DEFAULT_NAME = 'Fetch TODO (Async Demo)';

@Component({
  selector: 'app-script-runner',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    CodeEditor,
    BrowserLimitationBanner,
  ],
  templateUrl: './script-runner.html',
  styleUrls: ['./script-runner.css'],
})
export class ScriptRunner implements OnInit, DoCheck, OnDestroy {
  @Input({ required: true }) instanceId!: string;
  private toolState: ToolState | null = null;
  private stateFingerprint = '';
  private activeAbortController: AbortController | null = null;
  private endActiveScriptOp: (() => void) | null = null;
  private readonly activeOps = inject(ActiveOperationsService, { optional: true });
  private destroyed = false;

  constructor(private instanceService: InstanceService) {}

  inputs = DEFAULT_INPUTS;
  script = DEFAULT_SCRIPT;
  scriptName = DEFAULT_NAME;
  definition = signal(
    JSON.stringify(
      {
        name: DEFAULT_NAME,
        inputs: { todoId: 1 },
        script: DEFAULT_SCRIPT,
      },
      null,
      2,
    ),
  );

  result = signal('');
  status = signal<RunnerStatus>('idle');
  durationMs = signal<number | null>(null);
  truncated = signal(false);
  inputType: 'json' | 'object' = 'json';
  timeoutMs = 5000;
  readonly timeoutOptions = [
    { value: 2000, label: '2s timeout' },
    { value: 5000, label: '5s timeout' },
    { value: 10000, label: '10s timeout' },
    { value: 30000, label: '30s timeout' },
  ];

  readonly sandboxDetails = [
    'Scripts execute in a short-lived Web Worker with locked-down storage, messaging, and nested worker globals (no DOM, cookies, localStorage, or IndexedDB access).',
    'Runs enforce a hard execution timeout (2s–30s), manual cancellation via worker.terminate(), and output caps (200 log lines / 128 KB).',
    'fetch() inside the worker forces credentials: "omit", blocks same-origin calls to Workbench, and remains subject to browser CORS and mixed-content rules.',
  ];

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'js-playground');
    this.restoreToolState(this.toolState.state());
    this.stateFingerprint = JSON.stringify(this.readToolState());
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    this.endActiveScriptOp?.();
    this.endActiveScriptOp = null;
  }

  ngDoCheck(): void {
    const snapshot = this.readToolState();
    const fingerprint = JSON.stringify(snapshot);
    if (!this.toolState || fingerprint === this.stateFingerprint) return;
    this.stateFingerprint = fingerprint;
    this.toolState.save(snapshot);
  }

  private saveToolState(): void {
    if (!this.toolState) return;
    const snapshot = this.readToolState();
    this.stateFingerprint = JSON.stringify(snapshot);
    this.toolState.save(snapshot);
  }

  setScriptName(value: string): void {
    this.scriptName = value;
    this.saveToolState();
  }

  setScript(value: string): void {
    this.script = value;
    this.saveToolState();
  }

  setInputs(value: string): void {
    this.inputs = value;
    this.saveToolState();
  }

  setTimeoutMs(value: number): void {
    this.timeoutMs = Number(value) || 5000;
    this.saveToolState();
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: { inputs: this.inputs, script: this.script, scriptName: this.scriptName, definition: this.definition() },
      output: {
        result: this.result(),
        status: this.status() === 'running' ? 'idle' : this.status(),
        durationMs: this.durationMs(),
        truncated: this.truncated(),
      },
      options: { inputType: this.inputType, timeoutMs: this.timeoutMs },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.inputs = state.input['inputs'];
    this.script = state.input['script'];
    this.scriptName = state.input['scriptName'];
    this.definition.set(state.input['definition']);
    this.result.set(state.output['result'] ?? '');
    this.status.set(state.output['status'] ?? 'idle');
    this.durationMs.set(state.output['durationMs'] ?? null);
    this.truncated.set(Boolean(state.output['truncated']));
    this.inputType = state.options['inputType'] ?? 'json';
    this.timeoutMs = Number(state.options['timeoutMs'] ?? 5000);
  }

  setInputType(type: 'json' | 'object') {
    this.inputType = type;
    if (type === 'json') {
      try {
        const parsed = JSON.parse(this.inputs);
        this.inputs = JSON.stringify(parsed, null, 2);
      } catch {
        // Keep inputs as is if not valid JSON
      }
    }
    this.saveToolState();
  }

  async execute() {
    this.activeAbortController?.abort();
    this.endActiveScriptOp?.();
    const controller = new AbortController();
    this.activeAbortController = controller;
    const endOp = this.activeOps?.begin('script-execution') ?? null;
    this.endActiveScriptOp = endOp;

    this.status.set('running');
    this.durationMs.set(null);
    this.truncated.set(false);

    try {
      let options: ScriptRunOptions;
      if (this.inputType === 'json') {
        const clean = this.inputs.trim();
        const parsed = clean ? JSON.parse(clean) : {};
        options = { inputs: parsed, timeoutMs: this.timeoutMs, signal: controller.signal };
      } else {
        options = {
          rawInputs: this.inputs,
          isObjectInput: true,
          timeoutMs: this.timeoutMs,
          signal: controller.signal,
        };
      }

      const output = await runScript(this.script, options);
      if (this.destroyed || controller.signal.aborted) return;

      let outputText = '';
      if (output.logs && output.logs.length > 0) {
        outputText += `--- Console Logs ---\n${output.logs.join('\n')}\n\n--- Return Value ---\n`;
      }

      if (output.isUndefined) {
        outputText +=
          output.logs && output.logs.length > 0
            ? '(No return value)'
            : 'Execution finished with undefined return value.';
      } else if (typeof output.value === 'string') {
        outputText += output.value;
      } else {
        try {
          outputText += JSON.stringify(output.value, null, 2) ?? String(output.value);
        } catch {
          outputText += String(output.value);
        }
      }

      this.result.set(outputText);
      this.durationMs.set(output.durationMs);
      this.truncated.set(output.truncated);
      this.status.set('success');
    } catch (error) {
      if (this.destroyed) return;
      const err = error as Error & { logs?: string[]; truncated?: boolean };
      if (controller.signal.aborted) {
        this.result.set('Execution cancelled by user.');
        this.status.set('cancelled');
      } else {
        let errorText = `Script failed: ${err?.message || String(error)}`;
        if (err?.logs && err.logs.length > 0) {
          errorText = `--- Console Logs ---\n${err.logs.join('\n')}\n\n` + errorText;
        }
        this.result.set(errorText);
        this.truncated.set(Boolean(err?.truncated));
        this.status.set('error');
      }
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
      endOp?.();
      if (this.endActiveScriptOp === endOp) {
        this.endActiveScriptOp = null;
      }
    }
    if (!this.destroyed) {
      this.saveToolState();
    }
  }

  cancelExecution(): void {
    this.activeAbortController?.abort();
  }

  clearOutput(): void {
    this.result.set('');
    this.durationMs.set(null);
    this.truncated.set(false);
    if (this.status() !== 'running') {
      this.status.set('idle');
    }
    this.saveToolState();
  }

  reset() {
    this.activeAbortController?.abort();
    this.scriptName = DEFAULT_NAME;
    this.inputs = DEFAULT_INPUTS;
    this.script = DEFAULT_SCRIPT;
    this.inputType = 'json';
    this.timeoutMs = 5000;
    this.definition.set(
      JSON.stringify(
        {
          name: DEFAULT_NAME,
          inputs: { todoId: 1 },
          script: DEFAULT_SCRIPT,
        },
        null,
        2,
      ),
    );
    this.result.set('');
    this.durationMs.set(null);
    this.truncated.set(false);
    this.status.set('idle');
    this.saveToolState();
  }

  exportDefinition() {
    let parsedInputs: unknown = this.inputs;
    try {
      parsedInputs = JSON.parse(this.inputs || '{}');
    } catch {
      parsedInputs = this.inputs;
    }
    this.definition.set(
      JSON.stringify(
        { name: this.scriptName, inputs: parsedInputs, script: this.script },
        null,
        2,
      ),
    );
    this.saveToolState();
  }

  importDefinition() {
    try {
      const raw = JSON.parse(this.definition());
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        this.result.set('Invalid script definition: Root must be a JSON object.');
        this.status.set('error');
        this.saveToolState();
        return;
      }

      const value = raw as { name?: unknown; inputs?: unknown; script?: unknown };
      this.scriptName = typeof value.name === 'string' ? value.name : 'Imported Script';

      if (typeof value.inputs === 'string') {
        this.inputs = value.inputs;
      } else if (value.inputs !== undefined && value.inputs !== null) {
        this.inputs = JSON.stringify(value.inputs, null, 2);
      } else {
        this.inputs = '{}';
      }

      this.script = typeof value.script === 'string' ? value.script : 'return inputs;';
      this.result.set('Script imported successfully.');
      this.status.set('imported');
    } catch {
      this.result.set('Invalid script definition JSON syntax.');
      this.status.set('error');
    }
    this.saveToolState();
  }
}

export { ScriptRunner as JsPlayground };
