import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, vi } from 'vitest';
import { InstanceService } from '../../../core/tool/tool-instance';
import { evaluateTestCase, RegexWorkerRequest, RegexWorkerResponse } from '../../../core/engines/regex-engine';
import { RegexTester } from './regex-tester';

class MockRegexWorker {
  static instances: MockRegexWorker[] = [];
  static shouldRespond = true;

  onmessage: ((event: MessageEvent<RegexWorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;

  constructor() {
    MockRegexWorker.instances.push(this);
  }

  postMessage(request: RegexWorkerRequest): void {
    if (!MockRegexWorker.shouldRespond) return;

    this.onmessage?.({
      data: {
        requestId: request.requestId,
        results: request.testCases.map((testCase) => ({
          id: testCase.id,
          text: testCase.text,
          ...evaluateTestCase(testCase.text, request.pattern, request.flags, request.replacement),
        })),
      },
    } as MessageEvent<RegexWorkerResponse>);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('RegexTester', () => {
  let fixture: ComponentFixture<RegexTester>;
  let component: RegexTester;
  let instanceService: InstanceService;

  beforeEach(async () => {
    MockRegexWorker.instances = [];
    MockRegexWorker.shouldRespond = true;
    vi.stubGlobal('Worker', MockRegexWorker);

    await TestBed.configureTestingModule({
      imports: [RegexTester],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const inst = instanceService.open('regex-tester');

    fixture = TestBed.createComponent(RegexTester);
    component = fixture.componentInstance;
    component.instanceId = inst.id;
    fixture.detectChanges();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('evaluates valid patterns and reports syntax errors safely', () => {
    expect(component.regexError()).toBe('');

    component.pattern.set('(');
    expect(component.regexError()).toBeTruthy();

    component.pattern.set('\\d+');
    component.testCases.set([{ id: '1', text: 'item 42 and 99' }]);
    expect(component.regexError()).toBe('');
  });

  it('evaluates test cases in a worker and terminates it after completion', async () => {
    component.setPattern('\\d+');
    component.updateTestCase('1', 'item 42 and 99');

    await vi.waitFor(() => expect(component.evaluations()[0].matchCount).toBe(2));

    expect(MockRegexWorker.instances).toHaveLength(1);
    expect(MockRegexWorker.instances[0].terminated).toBe(true);
    expect(component.isEvaluating()).toBe(false);
  });

  it('terminates regex evaluation after the timeout', async () => {
    MockRegexWorker.shouldRespond = false;
    component.setPattern('(a+)+$');
    component.updateTestCase('1', `${'a'.repeat(28)}!`);

    await vi.waitFor(() => expect(component.evaluationError()).toContain('exceeded 1 second'), {
      timeout: 2000,
    });

    expect(MockRegexWorker.instances).toHaveLength(1);
    expect(MockRegexWorker.instances[0].terminated).toBe(true);
    expect(component.isEvaluating()).toBe(false);
  });
});
