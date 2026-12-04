import { Component, ElementRef, Input, OnInit, ViewChild, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { DiffEditor } from '../../../shared/diff-editor/diff-editor';
import { diffJson, sortAndFormatJson } from '../../../core/engines/json-diff-engine';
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
    try {
      const formattedLeft = sortAndFormatJson(this.left());
      const formattedRight = sortAndFormatJson(this.right());
      this.toolState()?.updateInput({ left: formattedLeft, right: formattedRight });
      this.toolState()?.updateOutput({ comparedLeft: formattedLeft, comparedRight: formattedRight });
      this.runDiff(formattedLeft, formattedRight);
    } catch (err) {
      this.toolState()?.updateOutput({ errorMsg: `Formatting error: ${(err as Error).message}` });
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

  private runDiff(leftVal: string, rightVal: string) {
    try {
      const { summary, changeCount } = diffJson(leftVal, rightVal);
      this.toolState()?.updateOutput({ result: summary, changeCount, isIdentical: changeCount === 0, errorMsg: null });
    } catch (error) {
      const msg = `Invalid JSON: ${(error as Error).message}`;
      this.toolState()?.updateOutput({ errorMsg: msg, changeCount: null, isIdentical: false, result: msg });
    }
  }
}
