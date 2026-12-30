export type HighlightLanguage =
  | 'csharp'
  | 'sql'
  | 'powershell'
  | 'shell'
  | 'json'
  | 'xml'
  | 'html'
  | 'typescript'
  | 'javascript'
  | 'plaintext';

export interface HighlightToken {
  text: string;
  cls: string;
}

export interface RawMonacoToken {
  offset: number;
  type: string;
}

const MAX_CACHE_ENTRIES = 500;
export const MAX_HIGHLIGHT_CHARS = 256 * 1024;
export const MAX_CACHE_CHARS = 64 * 1024;

const tokenCache = new Map<string, HighlightToken[]>();
const languageReadyPromises = new Map<HighlightLanguage, Promise<void>>();
let monacoModulePromise: Promise<typeof import('monaco-editor')> | null = null;

export function clearHighlightCache(): void {
  tokenCache.clear();
}

function cacheKey(language: HighlightLanguage, code: string): string {
  return `${language}\0${code}`;
}

export function getCachedHighlightTokens(
  code: string,
  language: HighlightLanguage,
): HighlightToken[] | null {
  if (!code || language === 'plaintext' || code.length > MAX_HIGHLIGHT_CHARS) {
    return code ? [{ text: code, cls: '' }] : [];
  }
  const key = cacheKey(language, code);
  const cached = tokenCache.get(key);
  if (!cached) return null;
  // Refresh insertion order for simple LRU eviction.
  tokenCache.delete(key);
  tokenCache.set(key, cached);
  return cached;
}

function setCachedHighlightTokens(
  code: string,
  language: HighlightLanguage,
  tokens: HighlightToken[],
): void {
  if (code.length > MAX_CACHE_CHARS) return;
  const key = cacheKey(language, code);
  if (tokenCache.has(key)) {
    tokenCache.delete(key);
  } else if (tokenCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = tokenCache.keys().next().value;
    if (oldestKey !== undefined) {
      tokenCache.delete(oldestKey);
    }
  }
  tokenCache.set(key, tokens);
}

/**
 * Splits text into lines identically to Monaco's `splitLines` helper.
 */
export function splitLinesForHighlight(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}

/**
 * Maps a Monaco Monarch token type (e.g. `keyword.cs`, `string.key.json`,
 * `comment.sql`) to a shared theme-adaptive Workbench token CSS class.
 */
export function mapMonacoTokenType(tokenType: string): string {
  if (!tokenType) return '';
  const type = tokenType.toLowerCase();

  if (type.startsWith('comment')) return 'wb-tok-comment';
  if (type.startsWith('string.key') || type.startsWith('attribute.name') || type.startsWith('annotation')) {
    return 'wb-tok-attr';
  }
  if (type.startsWith('string') || type.startsWith('regexp') || type.startsWith('attribute.value')) {
    return 'wb-tok-string';
  }
  if (type.startsWith('number')) return 'wb-tok-number';
  if (type.startsWith('type')) return 'wb-tok-type';
  if (
    type.startsWith('keyword') ||
    type.startsWith('metatag') ||
    type.startsWith('tag') ||
    type.startsWith('storage')
  ) {
    return 'wb-tok-keyword';
  }
  if (
    type.startsWith('variable') ||
    type.startsWith('predefined') ||
    type.startsWith('key')
  ) {
    return 'wb-tok-variable';
  }
  if (type.startsWith('identifier.function') || type.startsWith('function')) {
    return 'wb-tok-function';
  }
  if (type.startsWith('delimiter') || type.startsWith('operator')) {
    return 'wb-tok-operator';
  }
  return '';
}

/**
 * Converts per-line Monaco tokens into a flat, coalesced token list suitable
 * for direct Angular template rendering without `innerHTML`.
 */
export function tokensFromMonacoLines(
  lines: string[],
  tokenLines: RawMonacoToken[][],
): HighlightToken[] {
  const output: HighlightToken[] = [];

  const push = (text: string, cls: string) => {
    if (!text) return;
    const prev = output[output.length - 1];
    if (prev && prev.cls === cls) {
      prev.text += text;
    } else {
      output.push({ text, cls });
    }
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    const lineTokens = tokenLines[lineIndex] ?? [];

    if (line.length > 0) {
      if (lineTokens.length === 0) {
        push(line, '');
      } else {
        for (let i = 0; i < lineTokens.length; i++) {
          const current = lineTokens[i];
          const start = Math.max(0, Math.min(current.offset, line.length));
          const end =
            i + 1 < lineTokens.length
              ? Math.max(start, Math.min(lineTokens[i + 1].offset, line.length))
              : line.length;
          if (end <= start) continue;
          const slice = line.slice(start, end);
          const isWhitespaceOnly = /^\s+$/.test(slice);
          push(slice, isWhitespaceOnly ? '' : mapMonacoTokenType(current.type));
        }
      }
    }

    if (lineIndex < lines.length - 1) {
      push('\n', '');
    }
  }

  return output;
}

async function loadMonaco(): Promise<typeof import('monaco-editor')> {
  if (!monacoModulePromise) {
    monacoModulePromise = import('monaco-editor').catch((err) => {
      monacoModulePromise = null;
      throw err;
    });
  }
  return monacoModulePromise;
}

async function ensureLanguageLoaded(
  monaco: typeof import('monaco-editor'),
  language: HighlightLanguage,
): Promise<void> {
  let ready = languageReadyPromises.get(language);
  if (!ready) {
    ready = monaco.editor
      .colorize(' ', language, { tabSize: 4 })
      .then(() => undefined)
      .catch(() => {
        languageReadyPromises.delete(language);
      });
    languageReadyPromises.set(language, ready);
  }
  await ready;
}

/**
 * Tokenizes a code string using Monaco Editor's built-in Monarch grammars.
 * Dynamically imports `monaco-editor` on demand, caches tokenized results,
 * and falls back gracefully to plain text if Monaco cannot load.
 */
export async function highlightCodeWithMonaco(
  code: string,
  language: HighlightLanguage,
): Promise<HighlightToken[]> {
  if (!code) return [];
  if (language === 'plaintext' || code.length > MAX_HIGHLIGHT_CHARS) {
    return [{ text: code, cls: '' }];
  }

  const cached = getCachedHighlightTokens(code, language);
  if (cached) return cached;

  try {
    const monaco = await loadMonaco();
    await ensureLanguageLoaded(monaco, language);
    const lines = splitLinesForHighlight(code);
    const monacoTokens = monaco.editor.tokenize(code, language);
    const tokens = tokensFromMonacoLines(lines, monacoTokens);
    setCachedHighlightTokens(code, language, tokens);
    return tokens;
  } catch {
    return [{ text: code, cls: '' }];
  }
}
