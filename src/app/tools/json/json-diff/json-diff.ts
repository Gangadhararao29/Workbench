import { Component, ElementRef, Input, OnInit, ViewChild, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { DiffEditor } from '../../../shared/diff-editor/diff-editor';
import { diffJson, sortAndFormatJsonWithParsed } from '../../../core/engines/json-diff-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState } from '../../../core/tool/tool-state';
import { defaultToolStateFor } from '../../../core/tool/tool-state-defaults';

const DEFAULT_STATE = defaultToolStateFor('json-diff')!;
const MIN_INPUTS_HEIGHT = 110;
const MIN_RESULT_HEIGHT = 160;
const RESIZER_ALLOWANCE = 20;

@Component({
  selector: 'app-json-diff',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, CodeEditor, DiffEditor],
  templateUrl: './json-diff.html',
  styleUrls: ['./json-diff.css'],
})
export class JsonDiff implements OnInit {
  @Input({ required: true }) instanceId!: string;
  @ViewChild('diffWorkspace') diffWorkspace?: ElementRef<HTMLDivElement>;
  @ViewChild('inputsGrid') inputsGrid?: ElementRef<HTMLDivElement>;

  private toolState = signal<ToolState | null>(null);
  inputsHeight = signal<number | null>(null);
  isResizing = signal(false);

  private dragStartY = 0;
  private dragStartHeight = 0;
  left = computed(() => this.toolState()?.state().input['left'] ?? DEFAULT_STATE.input['left']);
  right = computed(() => this.toolState()?.state().input['right'] ?? DEFAULT_STATE.input['right']);
  comparedLeft = computed(() => this.toolState()?.state().output['comparedLeft'] ?? this.left());
  comparedRight = computed(() => this.toolState()?.state().output['comparedRight'] ?? this.right());
  result = computed(() => this.toolState()?.state().output['result'] ?? '');
  changeCount = computed(() => this.toolState()?.state().output['changeCount'] ?? null);
  isIdentical = computed(() => this.toolState()?.state().output['isIdentical'] ?? false);
  errorMsg = computed(() => this.toolState()?.state().output['errorMsg'] ?? null);
  viewMode = computed(() => this.toolState()?.state().options['viewMode'] ?? 'visual');
  renderSideBySide = computed(() => this.toolState()?.state().options['renderSideBySide'] ?? true);
  ignoreTrimWhitespace = computed(() => this.toolState()?.state().options['ignoreTrimWhitespace'] ?? false);

  constructor(private instanceService: InstanceService) {}

  ngOnInit() {
    this.toolState.set(new ToolState(this.instanceService, this.instanceId));
    this.compare();
  }

  setViewMode(mode: 'visual' | 'semantic') {
    this.toolState()?.updateOptions({ viewMode: mode });
  }

  setSideBySide(renderSideBySide: boolean) {
    this.toolState()?.updateOptions({ renderSideBySide });
  }

  setIgnoreTrimWhitespace(ignoreTrimWhitespace: boolean) {
    this.toolState()?.updateOptions({ ignoreTrimWhitespace });
  }

  onSplitResizeStart(event: PointerEvent) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    const gridEl = this.inputsGrid?.nativeElement;
    if (!gridEl) return;

    this.isResizing.set(true);
    this.dragStartY = event.clientY;
    this.dragStartHeight = gridEl.getBoundingClientRect().height;

    const target = event.currentTarget as HTMLElement | null;
    if (target && typeof target.setPointerCapture === 'function') {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic test environments
      }
    }
  }

  onSplitResizeMove(event: PointerEvent) {
    if (!this.isResizing()) return;
    const delta = event.clientY - this.dragStartY;
    this.inputsHeight.set(this.clampInputsHeight(this.dragStartHeight + delta));
  }

  onSplitResizeEnd(event: PointerEvent) {
    if (!this.isResizing()) return;
    this.isResizing.set(false);
    const target = event.currentTarget as HTMLElement | null;
    if (target && typeof target.releasePointerCapture === 'function') {
      try {
        target.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer capture was not active
      }
    }
  }

  onSplitResizeKeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    event.stopPropagation();
    const measured = this.inputsGrid?.nativeElement.getBoundingClientRect().height;
    const current = this.inputsHeight() ?? (measured && measured > 0 ? measured : 190);
    const step = event.key === 'ArrowDown' ? 24 : -24;
    this.inputsHeight.set(this.clampInputsHeight(current + step));
  }

  private clampInputsHeight(candidate: number): number {
    const workspaceHeight = this.diffWorkspace?.nativeElement.getBoundingClientRect().height ?? 0;
    const maxInputsHeight =
      workspaceHeight > 0
        ? Math.max(MIN_INPUTS_HEIGHT, workspaceHeight - MIN_RESULT_HEIGHT - RESIZER_ALLOWANCE)
        : 600;
    return Math.round(Math.min(maxInputsHeight, Math.max(MIN_INPUTS_HEIGHT, candidate)));
  }

  formatAndSort() {
    const rawLeft = this.left();
    const rawRight = this.right();
    const errors: string[] = [];
    let nextLeft = rawLeft;
    let nextRight = rawRight;
    let parsedLeft: unknown;
    let parsedRight: unknown;
    let leftOk = false;
    let rightOk = false;

    try {
      const res = sortAndFormatJsonWithParsed(rawLeft);
      nextLeft = res.formatted;
      parsedLeft = res.parsed;
      leftOk = Boolean(rawLeft.trim());
    } catch (err) {
      errors.push(`JSON A: ${(err as Error).message}`);
    }

    try {
      const res = sortAndFormatJsonWithParsed(rawRight);
      nextRight = res.formatted;
      parsedRight = res.parsed;
      rightOk = Boolean(rawRight.trim());
    } catch (err) {
      errors.push(`JSON B: ${(err as Error).message}`);
    }

    const inputPatch: Record<string, string> = {};
    const outputPatch: Record<string, string> = {};
    if (nextLeft !== rawLeft) {
      inputPatch['left'] = nextLeft;
    }
    if (nextRight !== rawRight) {
      inputPatch['right'] = nextRight;
    }
    outputPatch['comparedLeft'] = nextLeft;
    outputPatch['comparedRight'] = nextRight;
    if (Object.keys(inputPatch).length > 0) {
      this.toolState()?.updateInput(inputPatch);
    }
    this.toolState()?.updateOutput(outputPatch);

    if (errors.length > 0) {
      const msg = `Formatting error: ${errors.join(' | ')}`;
      this.toolState()?.updateOutput({ errorMsg: msg, changeCount: null, isIdentical: false, result: msg });
      return;
    }

    if (leftOk && rightOk) {
      this.runDiff(parsedLeft, parsedRight);
    } else {
      this.runDiff(nextLeft, nextRight);
    }
  }

  onLeftChange(val: string) {
    this.toolState()?.updateInput({ left: val });
  }

  onRightChange(val: string) {
    this.toolState()?.updateInput({ right: val });
  }

  compare() {
    this.toolState()?.updateOutput({ comparedLeft: this.left(), comparedRight: this.right() });
    this.runDiff(this.left(), this.right());
  }

  private runDiff(leftVal: string | unknown, rightVal: string | unknown) {
    try {
      const { summary, changeCount } = diffJson(leftVal, rightVal, { includeFormattedDelta: false });
      this.toolState()?.updateOutput({ result: summary, changeCount, isIdentical: changeCount === 0, errorMsg: null });
    } catch (error) {
      const msg = `Invalid JSON: ${(error as Error).message}`;
      this.toolState()?.updateOutput({ errorMsg: msg, changeCount: null, isIdentical: false, result: msg });
    }
  }
}
