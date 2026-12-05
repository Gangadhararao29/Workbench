import { Component, Injector, Input, OnInit, computed, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  MatchDetail,
  RegexEvaluationResult,
  validateRegex,
  evaluateTestCase,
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
export class RegexTester implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private injector = inject(Injector);
  private route = inject(ActivatedRoute, { optional: true });
  private toolState: ToolState | null = null;

  public instanceService = inject(InstanceService);

  pattern = signal('(?<prefix>user|admin)-(?<id>\\d+)');
  flags = signal('g');
  replacement = signal('account-$<id> ($<prefix>)');

  testCases = signal<Array<{ id: string; text: string }>>([
    { id: '1', text: 'user-108 and user-204 logged in' },
  ]);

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
    const pat = this.pattern();
    const flg = this.flags();
    const repl = this.replacement();
    const cases = this.testCases();

    return cases.map((c) => {
      const evalResult = evaluateTestCase(c.text, pat, flg, repl);
      return {
        id: c.id,
        text: c.text,
        ...evalResult,
      };
    });
  });

  addTestCase(): void {
    const current = this.testCases();
    const newId = String(Date.now());
    this.testCases.set([...current, { id: newId, text: 'new test string' }]);
  }

  removeTestCase(id: string): void {
    const current = this.testCases();
    if (current.length > 1) {
      this.testCases.set(current.filter((c) => c.id !== id));
    }
  }

  updateTestCase(id: string, text: string): void {
    const current = this.testCases();
    this.testCases.set(current.map((c) => (c.id === id ? { ...c, text } : c)));
  }

  getNamedGroupEntries(namedGroups: Record<string, string>): Array<{ key: string; value: string }> {
    return Object.entries(namedGroups).map(([key, value]) => ({ key, value }));
  }
}
