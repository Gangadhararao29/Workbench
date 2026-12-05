const RESULT_TYPE = 'workbench-worker-result';
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_LOG_LINES = 200;
const DEFAULT_MAX_OUTPUT_BYTES = 128 * 1024;

export interface ScriptRunOutput {
  value: unknown;
  logs: string[];
  isUndefined: boolean;
  truncated: boolean;
  durationMs: number;
}

export interface ScriptRunOptions {
  inputs?: unknown;
  rawInputs?: string;
  isObjectInput?: boolean;
  timeoutMs?: number;
  maxLogLines?: number;
  maxOutputBytes?: number;
  signal?: AbortSignal;
}

function buildWorkerSource(): string {
  return `
    'use strict';
    var MAX_LINES = 200;
    var MAX_BYTES = 131072;

    // Shadow sensitive worker globals so untrusted code cannot probe storage or spawn nested workers
    try {
      self.importScripts = function () { throw new Error('importScripts is disabled in JS Playground.'); };
    } catch (_) {}

    function safeFormat(arg, depth) {
      if (depth === void 0) depth = 0;
      if (arg === null) return 'null';
      if (arg === undefined) return 'undefined';
      if (typeof arg === 'string') return arg;
      if (typeof arg === 'number' || typeof arg === 'boolean' || typeof arg === 'bigint') return String(arg);
      if (typeof arg === 'symbol') return arg.toString();
      if (typeof arg === 'function') return '[Function: ' + (arg.name || 'anonymous') + ']';
      if (arg instanceof Error) return arg.stack || (arg.name + ': ' + arg.message);
      if (depth > 3) return '[Object]';
      try {
        var seen = [];
        return JSON.stringify(arg, function (_, v) {
          if (typeof v === 'object' && v !== null) {
            if (seen.indexOf(v) !== -1) return '[Circular]';
            seen.push(v);
          }
          if (typeof v === 'bigint') return v.toString() + 'n';
          if (typeof v === 'function') return '[Function]';
          return v;
        }, 2);
      } catch (_) {
        return String(arg);
      }
    }

    self.onmessage = async function (event) {
      var data = event.data || {};
      var id = data.id;
      MAX_LINES = typeof data.maxLogLines === 'number' ? data.maxLogLines : 200;
      MAX_BYTES = typeof data.maxOutputBytes === 'number' ? data.maxOutputBytes : 131072;

      var logs = [];
      var totalBytes = 0;
      var truncated = false;

      function pushLog(prefix, args) {
        if (truncated) return;
        if (logs.length >= MAX_LINES) {
          truncated = true;
          logs.push('[OUTPUT TRUNCATED: max ' + MAX_LINES + ' log entries reached]');
          return;
        }
        var parts = [];
        for (var i = 0; i < args.length; i++) {
          parts.push(safeFormat(args[i]));
        }
        var line = prefix ? prefix + ' ' + parts.join(' ') : parts.join(' ');
        if (line.length > 4096) {
          line = line.slice(0, 4096) + '... [line truncated]';
        }
        totalBytes += line.length;
        if (totalBytes > MAX_BYTES) {
          truncated = true;
          logs.push('[OUTPUT TRUNCATED: max ' + Math.round(MAX_BYTES / 1024) + ' KB output limit reached]');
          return;
        }
        logs.push(line);
      }

      var workerConsole = {
        log: function () { pushLog('', arguments); },
        info: function () { pushLog('[INFO]', arguments); },
        warn: function () { pushLog('[WARN]', arguments); },
        error: function () { pushLog('[ERROR]', arguments); },
        debug: function () { pushLog('[DEBUG]', arguments); },
        table: function (val) { pushLog('[TABLE]', [val]); },
        clear: function () { logs.length = 0; totalBytes = 0; truncated = false; }
      };

      var started = Date.now();
      try {
        var resolvedInputs = data.inputs;
        if (data.isObjectInput) {
          var raw = String(data.rawInputs || '').trim();
          var inputFn = new Function('"use strict"; return (' + (raw || '{}') + ');');
          resolvedInputs = inputFn();
        }

        var AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
        var fn = new AsyncFunction('inputs', 'console', 'indexedDB', 'caches', 'Worker', 'SharedWorker', 'BroadcastChannel', data.script);
        var value = await fn(
          resolvedInputs,
          workerConsole,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined
        );

        var isUndefined = value === undefined;
        var serializedValue = value;
        if (!isUndefined) {
          var formatted = safeFormat(value);
          if (formatted.length > MAX_BYTES) {
            serializedValue = formatted.slice(0, MAX_BYTES) + '\\n... [RETURN VALUE TRUNCATED]';
            truncated = true;
          }
        }

        self.postMessage({
          type: '${RESULT_TYPE}',
          id: id,
          value: serializedValue,
          logs: logs,
          isUndefined: isUndefined,
          truncated: truncated,
          durationMs: Date.now() - started
        });
      } catch (err) {
        var msg = err && err.stack ? err.stack : (err && err.message ? err.message : String(err));
        self.postMessage({
          type: '${RESULT_TYPE}',
          id: id,
          error: msg,
          logs: logs,
          truncated: truncated,
          durationMs: Date.now() - started
        });
      }
    };
  `;
}

export function runScript(
  script: string,
  inputsOrOptions?: unknown,
  fallbackTimeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<ScriptRunOutput> {
  return new Promise((resolve, reject) => {
    let options: ScriptRunOptions;
    if (
      inputsOrOptions &&
      typeof inputsOrOptions === 'object' &&
      !Array.isArray(inputsOrOptions) &&
      ('inputs' in inputsOrOptions ||
        'rawInputs' in inputsOrOptions ||
        'isObjectInput' in inputsOrOptions ||
        'timeoutMs' in inputsOrOptions ||
        'signal' in inputsOrOptions ||
        'maxLogLines' in inputsOrOptions ||
        'maxOutputBytes' in inputsOrOptions)
    ) {
      options = inputsOrOptions as ScriptRunOptions;
    } else {
      options = { inputs: inputsOrOptions };
    }

    if (options.signal?.aborted) {
      reject(new Error('Script cancelled by user.'));
      return;
    }

    if (typeof Worker === 'undefined') {
      reject(new Error('Web Workers are unavailable in this environment.'));
      return;
    }

    const timeoutMs = options.timeoutMs ?? fallbackTimeoutMs;
    const maxLogLines = options.maxLogLines ?? DEFAULT_MAX_LOG_LINES;
    const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
    const id = crypto.randomUUID();
    const startedAt = Date.now();

    const blob = new Blob([buildWorkerSource()], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);

    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timeoutHandle);
      options.signal?.removeEventListener('abort', handleAbort);
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
    };

    const finish = (error?: Error, result?: ScriptRunOutput) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(result!);
    };

    const handleAbort = () => {
      finish(new Error('Script cancelled by user.'));
    };

    const timeoutHandle = window.setTimeout(() => {
      finish(new Error(`Script timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    const handleMessage = (event: MessageEvent) => {
      const payload = event.data;
      if (!payload || payload.type !== RESULT_TYPE || payload.id !== id) return;

      if (payload.error) {
        const err = new Error(payload.error) as Error & { logs?: string[]; truncated?: boolean };
        err.logs = payload.logs || [];
        err.truncated = Boolean(payload.truncated);
        finish(err);
      } else {
        finish(undefined, {
          value: payload.value,
          logs: payload.logs || [],
          isUndefined: Boolean(payload.isUndefined),
          truncated: Boolean(payload.truncated),
          durationMs: typeof payload.durationMs === 'number' ? payload.durationMs : Date.now() - startedAt,
        });
      }
    };

    const handleError = (event: ErrorEvent) => {
      finish(new Error(event.message || 'Worker execution failed.'));
    };

    options.signal?.addEventListener('abort', handleAbort, { once: true });
    worker.addEventListener('message', handleMessage);
    worker.addEventListener('error', handleError);

    worker.postMessage({
      id,
      script,
      inputs: options.inputs,
      rawInputs: options.rawInputs,
      isObjectInput: Boolean(options.isObjectInput),
      maxLogLines,
      maxOutputBytes,
    });
  });
}
