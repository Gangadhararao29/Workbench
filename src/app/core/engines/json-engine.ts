import { parse as parseJsonc, printParseErrorCode, type ParseError } from 'jsonc-parser';

export interface JsonFormatOptions {
  indent?: number | string;
  sortKeys?: boolean;
  compact?: boolean;
}

export interface JsonErrorLocation {
  message: string;
  line: number;
  column: number;
  offset: number;
}

export interface JsonParseResult<T = any> {
  valid: boolean;
  data?: T;
  error?: string;
}

function resolveIndent(indentOption?: number | string): number | string {
  if (typeof indentOption === 'number') {
    return indentOption;
  }
  if (typeof indentOption === 'string') {
    if (indentOption === '4 spaces' || indentOption === '4') {
      return 4;
    }
    if (indentOption === 'Tab' || indentOption === '\t') {
      return '\t';
    }
  }
  return 2;
}

/**
 * Single source of truth for formatting JSON across Workbench.
 * Supports string input, object input, custom indentation (numbers or '2 spaces'/'4 spaces'),
 * compact minification, and recursive key sorting.
 */
export function formatJson(source: string | unknown, options: JsonFormatOptions = {}): string {
  const fromString = typeof source === 'string';
  let value: unknown;
  if (fromString) {
    const trimmed = source.trim();
    if (!trimmed) {
      throw new Error('Input is empty.');
    }
    value = JSON.parse(trimmed);
  } else {
    value = source;
  }

  if (options.sortKeys) {
    value = fromString ? sortFreshParsedJsonKeys(value) : sortJsonKeys(value);
  }

  if (options.compact) {
    return JSON.stringify(value);
  }

  return JSON.stringify(value, null, resolveIndent(options.indent));
}

/**
 * Minify JSON into a single line compact string.
 */
export function minifyJson(source: string | unknown): string {
  return formatJson(source, { compact: true });
}

/**
 * Convenience method for formatting with standard 2-space or custom indent.
 */
export function beautifyJson(source: string | unknown, indent: number = 2): string {
  return formatJson(source, { indent, compact: false });
}

/**
 * Validate that a string is valid JSON. Throws a descriptive Error if invalid.
 */
export function validateJson(source: string): void {
  if (!source || !source.trim()) {
    throw new Error('JSON input is empty.');
  }
  JSON.parse(source);
}

/**
 * Safely parse JSON without throwing.
 */
export function safeJsonParse<T = any>(source: string, fallback?: T): JsonParseResult<T> {
  try {
    const data = JSON.parse(source) as T;
    return { valid: true, data };
  } catch (err) {
    return {
      valid: false,
      data: fallback,
      error: (err as Error).message
    };
  }
}

function areKeysSorted(keys: string[]): boolean {
  for (let i = 1; i < keys.length; i++) {
    if (keys[i - 1] > keys[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Sorts object keys recursively in-place for freshly JSON.parse'd graphs where no external
 * references exist, avoiding array copies and unnecessary object allocations when keys are already sorted.
 */
export function sortFreshParsedJsonKeys(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      value[i] = sortFreshParsedJsonKeys(value[i]);
    }
    return value;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length <= 1 || areKeysSorted(keys)) {
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      record[key] = sortFreshParsedJsonKeys(record[key]);
    }
    return record;
  }

  keys.sort();
  const sortedObj: Record<string, unknown> = Object.create(null);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    sortedObj[key] = sortFreshParsedJsonKeys(record[key]);
  }
  return sortedObj;
}

/**
 * Recursively sorts all keys in an object or array of objects alphabetically.
 */
export function sortJsonKeys<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    const len = value.length;
    const result = new Array(len);
    for (let i = 0; i < len; i++) {
      result[i] = sortJsonKeys(value[i]);
    }
    return result as unknown as T;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return {} as T;
  }
  if (keys.length > 1 && !areKeysSorted(keys)) {
    keys.sort();
  }

  const sortedObj: Record<string, unknown> = Object.create(null);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    sortedObj[key] = sortJsonKeys(record[key]);
  }

  return sortedObj as T;
}

function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let column = 1;
  const limit = Math.min(Math.max(0, offset), text.length);
  for (let i = 0; i < limit; i++) {
    if (text[i] === '\n') {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  return { line, column };
}

/**
 * Validates strict JSON and returns exact 1-based line and column error details when invalid.
 */
export function locateJsonError(source: string): JsonErrorLocation | null {
  if (!source || !source.trim()) {
    return { message: 'JSON input is empty.', line: 1, column: 1, offset: 0 };
  }

  try {
    JSON.parse(source);
    return null;
  } catch (err) {
    const errors: ParseError[] = [];
    parseJsonc(source, errors, {
      allowTrailingComma: false,
      disallowComments: true,
      allowEmptyContent: false,
    });

    if (errors.length > 0) {
      const first = errors[0];
      const { line, column } = offsetToLineColumn(source, first.offset);
      return {
        message: `${printParseErrorCode(first.error)} (line ${line}, column ${column})`,
        line,
        column,
        offset: first.offset,
      };
    }

    const msg = (err as Error).message;
    const posMatch = msg.match(/position\s+(\d+)/i);
    const offset = posMatch ? parseInt(posMatch[1], 10) : 0;
    const { line, column } = offsetToLineColumn(source, offset);
    return {
      message: `${msg} (line ${line}, column ${column})`,
      line,
      column,
      offset,
    };
  }
}

export const LARGE_JSON_WORKER_THRESHOLD = 250 * 1024;

/**
 * Formats large JSON payloads in a background Web Worker to prevent UI freezes.
 */
export function formatJsonAsync(
  source: string,
  options: JsonFormatOptions = {},
): Promise<string> {
  if (typeof Worker === 'undefined' || source.length < LARGE_JSON_WORKER_THRESHOLD) {
    try {
      return Promise.resolve(formatJson(source, options));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  return new Promise((resolve, reject) => {
    const workerSrc = `
      function areSorted(keys) {
        for (var i = 1; i < keys.length; i++) {
          if (keys[i - 1] > keys[i]) return false;
        }
        return true;
      }
      function sortKeys(v) {
        if (v === null || typeof v !== 'object') return v;
        if (Array.isArray(v)) {
          for (var i = 0; i < v.length; i++) v[i] = sortKeys(v[i]);
          return v;
        }
        var keys = Object.keys(v);
        if (keys.length <= 1 || areSorted(keys)) {
          for (var i = 0; i < keys.length; i++) v[keys[i]] = sortKeys(v[keys[i]]);
          return v;
        }
        keys.sort();
        var out = Object.create(null);
        for (var i = 0; i < keys.length; i++) out[keys[i]] = sortKeys(v[keys[i]]);
        return out;
      }
      self.onmessage = function(e) {
        try {
          var d = e.data;
          var parsed = JSON.parse(d.source.trim());
          if (d.sortKeys) parsed = sortKeys(parsed);
          var res = d.compact ? JSON.stringify(parsed) : JSON.stringify(parsed, null, d.indent);
          self.postMessage({ ok: true, result: res });
        } catch (err) {
          self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
        }
      };
    `;
    const blob = new Blob([workerSrc], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);

    const indent = resolveIndent(options.indent);

    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };

    worker.onmessage = (e) => {
      cleanup();
      if (e.data?.ok) resolve(e.data.result);
      else reject(new Error(e.data?.error || 'JSON worker failed.'));
    };

    worker.onerror = (e) => {
      cleanup();
      reject(new Error(e.message || 'JSON worker error.'));
    };

    worker.postMessage({
      source,
      indent,
      sortKeys: Boolean(options.sortKeys),
      compact: Boolean(options.compact),
    });
  });
}
