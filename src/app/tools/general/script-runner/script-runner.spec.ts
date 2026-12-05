import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ScriptRunner } from './script-runner';

class MockWorker {
  static instances: MockWorker[] = [];
  listeners: Record<string, Array<(e: any) => void>> = {};
  postedMessages: any[] = [];
  terminated = false;

  constructor(public url: string) {
    MockWorker.instances.push(this);
  }

  addEventListener(type: string, cb: (e: any) => void) {
    (this.listeners[type] ??= []).push(cb);
  }

  removeEventListener(type: string, cb: (e: any) => void) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((fn) => fn !== cb);
  }

  postMessage(data: any) {
    this.postedMessages.push(data);
  }

  emitMessage(data: any) {
    (this.listeners['message'] ?? []).forEach((fn) => fn({ data }));
  }

  terminate() {
    this.terminated = true;
  }
}

describe('ScriptRunner (JS Playground)', () => {
  let instanceService: InstanceService;
  let fixture: ComponentFixture<ScriptRunner>;
  let component: ScriptRunner;
  const originalWorker = globalThis.Worker;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(async () => {
    MockWorker.instances = [];
    (globalThis as any).Worker = MockWorker;
    URL.createObjectURL = vi.fn(() => 'blob:mock-worker');
    URL.revokeObjectURL = vi.fn();

    await TestBed.configureTestingModule({
      imports: [ScriptRunner],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('js-playground');
    fixture = TestBed.createComponent(ScriptRunner);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();
    component = fixture.componentInstance;
  });

  afterEach(() => {
    (globalThis as any).Worker = originalWorker;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
    fixture.destroy();
  });

  function respondFromSandboxWorker(
    buildResponse: (posted: any) => Record<string, unknown>,
  ): any {
    const worker = MockWorker.instances.at(-1);
    expect(worker).toBeDefined();
    const posted = worker!.postedMessages[0];
    expect(posted).toBeDefined();

    worker!.emitMessage({
      type: 'workbench-worker-result',
      id: posted.id,
      durationMs: 2,
      truncated: false,
      ...buildResponse(posted),
    });

    return posted;
  }

  it('passes parsed JSON inputs directly without double-wrapping in json mode', async () => {
    component.setInputs('{"todoId": 42}');
    component.setScript('console.log("debug line"); return { ok: true, id: inputs.todoId };');

    const executePromise = component.execute();
    const posted = respondFromSandboxWorker(() => ({
      value: { ok: true, id: 42 },
      logs: ['debug line'],
      isUndefined: false,
    }));
    await executePromise;

    expect(posted.inputs).toEqual({ todoId: 42 });
    expect(posted.isObjectInput).toBe(false);
    expect(component.status()).toBe('success');
    expect(component.result()).toContain('--- Console Logs ---\ndebug line');
    expect(component.result()).toContain('"id": 42');
  });

  it('passes rawInputs and isObjectInput in object mode', async () => {
    component.setInputType('object');
    component.setInputs('{ count: 10, // comment\n}');
    component.setScript('return inputs.count;');

    const executePromise = component.execute();
    const posted = respondFromSandboxWorker(() => ({
      value: 10,
      logs: [],
      isUndefined: false,
    }));
    await executePromise;

    expect(posted.rawInputs).toBe('{ count: 10, // comment\n}');
    expect(posted.isObjectInput).toBe(true);
    expect(component.status()).toBe('success');
    expect(component.result()).toBe('10');
  });

  it('supports cancelling a running script and clearing output', async () => {
    component.setScript('while(true) {}');
    const executePromise = component.execute();
    expect(component.status()).toBe('running');

    component.cancelExecution();
    await executePromise;
    expect(component.status()).toBe('cancelled');
    expect(component.result()).toContain('cancelled');

    component.clearOutput();
    expect(component.result()).toBe('');
    expect(component.status()).toBe('idle');
  });

  it('resets inputType along with script, inputs, and status', () => {
    component.setInputType('object');
    component.setScript('return 1;');
    component.setInputs('{ a: 1 }');

    component.reset();

    expect(component.inputType).toBe('json');
    expect(component.status()).toBe('idle');
    expect(component.result()).toBe('');
    expect(component.inputs).toContain('"todoId": 1');
  });

  it('validates root object during importDefinition and saves error state', () => {
    component.definition.set('[1, 2, 3]');
    component.importDefinition();

    expect(component.status()).toBe('error');
    expect(component.result()).toBe('Invalid script definition: Root must be a JSON object.');
    expect(instanceService.getState(component.instanceId)?.output['status']).toBe('error');
  });
});
