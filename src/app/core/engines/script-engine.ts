const RESULT_TYPE = 'workbench-worker-result';
const DEFAULT_TIMEOUT_MS = 5000;
const MIN_TIMEOUT_MS = 10;
const MAX_TIMEOUT_MS = 120_000;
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
    var _postMessage = self.postMessage.bind(self);
    var _addEventListener = self.addEventListener.bind(self);
    var _origFetch = typeof self.fetch === 'function' ? self.fetch.bind(self) : null;
    var _selfOrigin = (function () {
      try {
        if (self.location && self.location.origin && self.location.origin !== 'null') {
          return self.location.origin;
        }
        if (self.location && typeof self.location.href === 'string' && self.location.href.indexOf('blob:') === 0) {
          return new URL(self.location.href.slice(5)).origin;
        }
      } catch (_) {}
      return '';
    })();

    function lockGlobal(name, value) {
      try {
        Object.defineProperty(self, name, {
          value: value,
          writable: false,
          configurable: false,
          enumerable: false
        });
      } catch (_) {
        try { self[name] = value; } catch (__) {}
      }
    }

    // Lock down sensitive worker globals so untrusted scripts cannot probe app storage,
    // spawn nested workers, spoof worker result messages, or send same-origin credentials.
    lockGlobal('importScripts', function () { throw new Error('importScripts is disabled in JS Playground.'); });
    lockGlobal('postMessage', function () { throw new Error('postMessage is disabled in JS Playground.'); });
    lockGlobal('indexedDB', undefined);
    lockGlobal('caches', undefined);
    lockGlobal('Worker', undefined);
    lockGlobal('SharedWorker', undefined);
    lockGlobal('BroadcastChannel', undefined);
    lockGlobal('XMLHttpRequest', undefined);
    lockGlobal('WebSocket', undefined);
    lockGlobal('EventSource', undefined);
    lockGlobal('localStorage', undefined);
    lockGlobal('sessionStorage', undefined);

    if (_origFetch) {
      lockGlobal('fetch', function sandboxedFetch(input, init) {
        var rawUrl = typeof input === 'string' ? input : (input && typeof input.url === 'string' ? input.url : String(input));
        var parsed;
        try {
          parsed = new URL(rawUrl);
        } catch (_) {
          return Promise.reject(new Error('Only absolute http(s) URLs are allowed in JS Playground fetch().'));
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return Promise.reject(new Error('Blocked fetch() protocol: ' + parsed.protocol));
        }
        if (_selfOrigin && parsed.origin === _selfOrigin) {
          return Promise.reject(new Error('Same-origin fetch() requests are blocked in JS Playground.'));
        }
        var safeInit = Object.assign({}, init || {}, { credentials: 'omit' });
        return _origFetch(parsed.toString(), safeInit);
      });
    }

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

    function toCloneableValue(value, formatted) {
      if (value === null || value === undefined) return value;
      var t = typeof value;
      if (t === 'string' || t === 'number' || t === 'boolean') return value;
      if (t === 'bigint' || t === 'symbol' || t === 'function' || value instanceof Error) {
        return formatted;
      }
      if (typeof structuredClone === 'function') {
        try {
          return structuredClone(value);
        } catch (_) {
          return formatted;
        }
      }
      try {
        return JSON.parse(JSON.stringify(value));
      } catch (_) {
        return formatted;
      }
    }

    var activeRunId = null;
    var activeLogs = [];
    var activeTruncated = false;
    var activeStarted = 0;
    var activeSettled = false;

    function postResultSafe(payload) {
      if (activeSettled) return;
      activeSettled = true;
      try {
        _postMessage(payload);
      } catch (cloneErr) {
        _postMessage({
          type: '${RESULT_TYPE}',
          id: payload.id,
          error: 'Failed to serialize script output: ' + (cloneErr && cloneErr.message ? cloneErr.message : String(cloneErr)),
          logs: activeLogs.slice(0, MAX_LINES),
          truncated: true,
          durationMs: Date.now() - activeStarted
        });
      }
    }

    _addEventListener('error', function (ev) {
      if (!activeRunId || activeSettled) return;
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      var err = ev.error;
      var msg = err && err.stack ? err.stack : (ev.message || 'Uncaught worker error.');
      postResultSafe({
        type: '${RESULT_TYPE}',
        id: activeRunId,
        error: msg,
        logs: activeLogs,
        truncated: activeTruncated,
        durationMs: Date.now() - activeStarted
      });
    });

    _addEventListener('unhandledrejection', function (ev) {
      if (!activeRunId || activeSettled) return;
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      var reason = ev.reason;
      var msg = reason && reason.stack ? reason.stack : (reason && reason.message ? reason.message : safeFormat(reason));
      postResultSafe({
        type: '${RESULT_TYPE}',
        id: activeRunId,
        error: 'Unhandled promise rejection: ' + msg,
        logs: activeLogs,
        truncated: activeTruncated,
        durationMs: Date.now() - activeStarted
      });
    });

    self.onmessage = async function (event) {
      self.onmessage = null;
      var data = event.data || {};
      var id = data.id;
      MAX_LINES = typeof data.maxLogLines === 'number' ? data.maxLogLines : 200;
      MAX_BYTES = typeof data.maxOutputBytes === 'number' ? data.maxOutputBytes : 131072;

      var logs = [];
      var totalBytes = 0;
      var truncated = false;
      activeRunId = id;
      activeLogs = logs;
      activeTruncated = false;
      activeStarted = Date.now();
      activeSettled = false;

      function pushLog(prefix, args) {
        if (truncated) return;
        if (logs.length >= MAX_LINES) {
          truncated = true;
          activeTruncated = true;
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
          activeTruncated = true;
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
        clear: function () { logs.length = 0; totalBytes = 0; truncated = false; activeTruncated = false; }
      };

      var sandboxArgs = [
        'indexedDB', 'caches', 'Worker', 'SharedWorker', 'BroadcastChannel',
        'postMessage', 'importScripts', 'XMLHttpRequest', 'WebSocket', 'EventSource',
        'localStorage', 'sessionStorage'
      ];

      var started = activeStarted;
      try {
        var resolvedInputs = data.inputs;
        if (data.isObjectInput) {
          var raw = String(data.rawInputs || '').trim();
          var inputFn = Function.apply(
            null,
            sandboxArgs.concat(['"use strict"; return (' + (raw || '{}') + ');'])
          );
          resolvedInputs = inputFn();
        }

        var AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
        var fn = AsyncFunction.apply(null, ['inputs', 'console'].concat(sandboxArgs, [data.script]));
        var value = await fn(resolvedInputs, workerConsole);

        var isUndefined = value === undefined;
        var serializedValue = value;
        if (!isUndefined) {
          var formatted = safeFormat(value);
          if (formatted.length > MAX_BYTES) {
            serializedValue = formatted.slice(0, MAX_BYTES) + '\\n... [RETURN VALUE TRUNCATED]';
            truncated = true;
            activeTruncated = true;
          } else {
            serializedValue = toCloneableValue(value, formatted);
          }
        }

        postResultSafe({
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
        postResultSafe({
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

    const rawTimeout = Number(options.timeoutMs ?? fallbackTimeoutMs);
    const timeoutMs =
      Number.isFinite(rawTimeout) && rawTimeout > 0
        ? Math.min(Math.max(MIN_TIMEOUT_MS, rawTimeout), MAX_TIMEOUT_MS)
        : DEFAULT_TIMEOUT_MS;
    const maxLogLines = options.maxLogLines ?? DEFAULT_MAX_LOG_LINES;
    const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
    const id = crypto.randomUUID();
    const startedAt = Date.now();

    const blob = new Blob([buildWorkerSource()], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    let worker: Worker;
    try {
      worker = new Worker(workerUrl);
    } catch (err) {
      URL.revokeObjectURL(workerUrl);
      reject(new Error(`Failed to initialize script worker: ${(err as Error)?.message || String(err)}`));
      return;
    }

    let settled = false;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timeoutHandle !== undefined) {
        globalThis.clearTimeout(timeoutHandle);
      }
      options.signal?.removeEventListener('abort', handleAbort);
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('messageerror', handleMessageError);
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

    timeoutHandle = globalThis.setTimeout(() => {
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

    const handleMessageError = () => {
      finish(new Error('Worker returned an unserializable response.'));
    };

    const handleError = (event: ErrorEvent) => {
      finish(new Error(event.message || 'Worker execution failed.'));
    };

    options.signal?.addEventListener('abort', handleAbort, { once: true });
    worker.addEventListener('message', handleMessage);
    worker.addEventListener('messageerror', handleMessageError);
    worker.addEventListener('error', handleError);

    try {
      worker.postMessage({
        id,
        script,
        inputs: options.inputs,
        rawInputs: options.rawInputs,
        isObjectInput: Boolean(options.isObjectInput),
        maxLogLines,
        maxOutputBytes,
      });
    } catch (err) {
      finish(new Error(`Failed to send inputs to script worker: ${(err as Error)?.message || String(err)}`));
    }
  });
}
