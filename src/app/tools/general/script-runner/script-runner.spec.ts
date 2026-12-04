import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ScriptRunner } from './script-runner';

describe('ScriptRunner', () => {
  let instanceService: InstanceService;
  let fixture: ComponentFixture<ScriptRunner>;
  let component: ScriptRunner;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ScriptRunner],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('script-runner');
    fixture = TestBed.createComponent(ScriptRunner);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('iframe').forEach((frame) => frame.remove());
    fixture.destroy();
  });

  function respondFromSandboxIframe(
    buildResponse: (posted: any) => Record<string, unknown>,
  ): any {
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();

    let postedPayload: any = null;
    if (iframe.contentWindow) {
      vi.spyOn(iframe.contentWindow, 'postMessage').mockImplementation((data: any) => {
        postedPayload = data;
      });
    }

    iframe.dispatchEvent(new Event('load'));
    expect(postedPayload).not.toBeNull();

    window.dispatchEvent(
      new MessageEvent('message', {
        source: iframe.contentWindow,
        data: {
          source: 'workbench-script-result',
          id: postedPayload.id,
          ...buildResponse(postedPayload),
        },
      }),
    );

    return postedPayload;
  }

  it('passes parsed JSON inputs directly without double-wrapping in json mode', async () => {
    component.setInputs('{"todoId": 42}');
    component.setScript('console.log("debug line"); return { ok: true, id: inputs.todoId };');

    const executePromise = component.execute();
    const posted = respondFromSandboxIframe(() => ({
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
    const posted = respondFromSandboxIframe(() => ({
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
