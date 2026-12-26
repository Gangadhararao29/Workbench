import { Component, Injector, Input, OnDestroy, OnInit, computed, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  MatchDetail,
  RegexEvaluationResult,
  RegexWorkerResponse,
  escapeHtml,
  validateRegex,
} from '../../../core/engines/regex-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

export interface TestCaseEvaluation extends RegexEvaluationResult {
  id: string;
  text: string;
}

export type { MatchDetail };

@Component({
  selector: 'app-regex-tester',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './regex-tester.html',
  styleUrls: ['./regex-tester.css'],
})
export class RegexTester implements OnDestroy, OnInit {
  @Input({ required: true }) instanceId!: string;
  private injector = inject(Injector);
  private route = inject(ActivatedRoute, { optional: true });
  private toolState: ToolState | null = null;

  public instanceService = inject(InstanceService);

  private readonly evaluationDebounceMs = 100;
  private readonly evaluationTimeoutMs = 1000;
  private evaluationRequestId = 0;
  private evaluationTimer: ReturnType<typeof setTimeout> | undefined;
  private workerTimeout: ReturnType<typeof setTimeout> | undefined;
  private regexWorker: Worker | undefined;
  private results = signal<Array<TestCaseEvaluation>>([]);

  pattern = signal('(?<prefix>user|admin)-(?<id>\\d+)');
  flags = signal('g');
  replacement = signal('account-$<id> ($<prefix>)');

  testCases = signal<Array<{ id: string; text: string }>>([
    { id: '1', text: 'user-108 and user-204 logged in' },
  ]);
  isEvaluating = signal(false);
  evaluationError = signal('');

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'regex-tester');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );

    const qp = this.route?.snapshot?.queryParamMap;
    const qPattern = qp?.get('pattern');
    if (qPattern) {
      this.pattern.set(qPattern);
      const qFlags = qp?.get('flags');
      if (qFlags !== null && qFlags !== undefined) this.flags.set(qFlags);
      const qSample = qp?.get('sample');
      if (qSample) this.testCases.set([{ id: '1', text: qSample }]);
    }

    this.scheduleEvaluation();
  }

  ngOnDestroy(): void {
    this.cancelEvaluation();
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: { pattern: this.pattern(), flags: this.flags(), replacement: this.replacement(), testCases: this.testCases() },
      output: {},
      options: {},
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.pattern.set(state.input['pattern']);
    this.flags.set(state.input['flags']);
    this.replacement.set(state.input['replacement']);
    this.testCases.set(state.input['testCases'] ?? []);
  }

  regexError = computed(() => {
    const res = validateRegex(this.pattern(), this.flags());
    return res.valid ? '' : res.error ?? '';
  });

  evaluations = computed<TestCaseEvaluation[]>(() => {
    const resultsById = new Map(this.results().map((result) => [result.id, result]));
    return this.testCases().map((testCase) => resultsById.get(testCase.id) ?? {
      id: testCase.id,
      text: testCase.text,
      highlightedHtml: escapeHtml(testCase.text),
      replacedText: testCase.text,
      matches: [],
      matchCount: 0,
    });
  });

  setPattern(pattern: string): void {
    this.pattern.set(pattern);
    this.scheduleEvaluation();
  }

  setFlags(flags: string): void {
    this.flags.set(flags);
    this.scheduleEvaluation();
  }

  setReplacement(replacement: string): void {
    this.replacement.set(replacement);
    this.scheduleEvaluation();
  }

  addTestCase(): void {
    const current = this.testCases();
    const newId = crypto.randomUUID();
    this.testCases.set([...current, { id: newId, text: 'new test string' }]);
    this.scheduleEvaluation();
  }

  removeTestCase(id: string): void {
    const current = this.testCases();
    if (current.length > 1) {
      this.testCases.set(current.filter((c) => c.id !== id));
      this.scheduleEvaluation();
    }
  }

  updateTestCase(id: string, text: string): void {
    const current = this.testCases();
    this.testCases.set(current.map((c) => (c.id === id ? { ...c, text } : c)));
    this.scheduleEvaluation();
  }

  getNamedGroupEntries(namedGroups: Record<string, string>): Array<{ key: string; value: string }> {
    return Object.entries(namedGroups).map(([key, value]) => ({ key, value }));
  }

  private scheduleEvaluation(): void {
    this.cancelEvaluation();
    this.results.set([]);
    this.evaluationError.set('');
    this.isEvaluating.set(true);

    const requestId = ++this.evaluationRequestId;
    this.evaluationTimer = globalThis.setTimeout(() => {
      this.evaluationTimer = undefined;
      this.runEvaluation(requestId);
    }, this.evaluationDebounceMs);
  }

  private runEvaluation(requestId: number): void {
    if (requestId !== this.evaluationRequestId) return;

    let worker: Worker;
    try {
      worker = new Worker(new URL('../../../core/engines/regex-engine.worker', import.meta.url), {
        type: 'module',
      });
    } catch (error) {
      this.evaluationError.set(
        `Unable to start regex evaluation: ${error instanceof Error ? error.message : String(error)}`,
      );
      this.isEvaluating.set(false);
      return;
    }

    this.regexWorker = worker;
    const finish = (error?: string, response?: RegexWorkerResponse): void => {
      if (requestId !== this.evaluationRequestId || this.regexWorker !== worker) return;

      if (this.workerTimeout !== undefined) {
        globalThis.clearTimeout(this.workerTimeout);
        this.workerTimeout = undefined;
      }
      worker.terminate();
      this.regexWorker = undefined;
      this.isEvaluating.set(false);

      if (error) {
        this.evaluationError.set(error);
      } else if (response) {
        this.results.set(response.results);
      }
    };

    worker.onmessage = (event: MessageEvent<RegexWorkerResponse>) => {
      if (event.data.requestId === requestId) finish(undefined, event.data);
    };
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      finish(event.message || 'Regex evaluation failed.');
    };
    worker.onmessageerror = () => finish('Regex worker returned an invalid response.');
    this.workerTimeout = globalThis.setTimeout(
      () => finish('Regex evaluation exceeded 1 second and was stopped.'),
      this.evaluationTimeoutMs,
    );

    try {
      worker.postMessage({
        requestId,
        pattern: this.pattern(),
        flags: this.flags(),
        replacement: this.replacement(),
        testCases: this.testCases(),
      });
    } catch (error) {
      finish(`Unable to send regex input to the worker: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private cancelEvaluation(): void {
    if (this.evaluationTimer !== undefined) {
      globalThis.clearTimeout(this.evaluationTimer);
      this.evaluationTimer = undefined;
    }
    if (this.workerTimeout !== undefined) {
      globalThis.clearTimeout(this.workerTimeout);
      this.workerTimeout = undefined;
    }
    this.regexWorker?.terminate();
    this.regexWorker = undefined;
  }
}
