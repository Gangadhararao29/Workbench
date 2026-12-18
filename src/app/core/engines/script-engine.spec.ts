// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runScript } from './script-engine';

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

describe('script-engine (Web Worker sandbox)', () => {
  const originalWorker = globalThis.Worker;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    MockWorker.instances = [];
    (globalThis as any).Worker = MockWorker;
    URL.createObjectURL = vi.fn(() => 'blob:mock-worker');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    (globalThis as any).Worker = originalWorker;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('rejects and terminates worker when timeout expires', async () => {
    const promise = runScript('while(true){}', {}, 40);
    const worker = MockWorker.instances[0];
    expect(worker).toBeDefined();

    await expect(promise).rejects.toThrow('Script timed out after 40ms.');
    expect(worker.terminated).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-worker');
  });

  it('cancels execution immediately when AbortSignal aborts', async () => {
    const controller = new AbortController();
    const promise = runScript('return 1;', { signal: controller.signal, timeoutMs: 5000 });
    const worker = MockWorker.instances[0];

    controller.abort();
    await expect(promise).rejects.toThrow('Script cancelled by user.');
    expect(worker.terminated).toBe(true);
  });

  it('resolves value, logs, truncated flag, and durationMs from worker response', async () => {
    const promise = runScript('console.log("hello"); return 42;', { inputs: { todoId: 7 }, maxLogLines: 50 });
    const worker = MockWorker.instances[0];
    const posted = worker.postedMessages[0];

    expect(posted.inputs).toEqual({ todoId: 7 });
    expect(posted.maxLogLines).toBe(50);

    worker.emitMessage({
      type: 'workbench-worker-result',
      id: posted.id,
      value: 42,
      logs: ['hello'],
      isUndefined: false,
      truncated: false,
      durationMs: 3,
    });

    const res = await promise;
    expect(res).toEqual({
      value: 42,
      logs: ['hello'],
      isUndefined: false,
      truncated: false,
      durationMs: 3,
    });
    expect(worker.terminated).toBe(true);
  });

  it('propagates worker error and logs when script throws', async () => {
    const promise = runScript('throw new Error("Boom");', {});
    const worker = MockWorker.instances[0];
    const posted = worker.postedMessages[0];

    worker.emitMessage({
      type: 'workbench-worker-result',
      id: posted.id,
      error: 'Error: Boom',
      logs: ['[ERROR] Boom'],
    });

    await expect(promise).rejects.toThrow('Error: Boom');
    expect(worker.terminated).toBe(true);
  });

  it('cleans up worker and rejects on messageerror', async () => {
    const promise = runScript('return { a: 1 };', {});
    const worker = MockWorker.instances[0];

    (worker.listeners['messageerror'] ?? []).forEach((fn) => fn({}));

    await expect(promise).rejects.toThrow('Worker returned an unserializable response.');
    expect(worker.terminated).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-worker');
  });

  it('revokes worker blob URL if Worker constructor throws', async () => {
    (globalThis as any).Worker = function ThrowingWorker() {
      throw new Error('CSP blocked blob worker');
    };

    await expect(runScript('return 1;', {})).rejects.toThrow('Failed to initialize script worker: CSP blocked blob worker');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-worker');
  });

  it('generates valid JavaScript worker source that locks down sensitive globals', () => {
    let capturedSource = '';
    const origBlob = globalThis.Blob;
    (globalThis as any).Blob = class MockBlob {
      constructor(parts: BlobPart[]) {
        capturedSource = parts.join('');
      }
    };
    try {
      const promise = runScript('return 1;', {});
      const worker = MockWorker.instances[0];
      worker.emitMessage({ type: 'workbench-worker-result', id: worker.postedMessages[0].id, value: 1, logs: [] });
      expect(() => new Function(capturedSource)).not.toThrow();
      expect(capturedSource).toContain("lockGlobal('indexedDB', undefined)");
      expect(capturedSource).toContain("lockGlobal('postMessage'");
      expect(capturedSource).toContain("credentials: 'omit'");
      return promise;
    } finally {
      (globalThis as any).Blob = origBlob;
    }
  });
});
