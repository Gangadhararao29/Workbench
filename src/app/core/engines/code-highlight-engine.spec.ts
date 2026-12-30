import { describe, expect, it } from 'vitest';
import {
  MAX_HIGHLIGHT_CHARS,
  getCachedHighlightTokens,
  highlightCodeWithMonaco,
  mapMonacoTokenType,
  splitLinesForHighlight,
  tokensFromMonacoLines,
} from './code-highlight-engine';

describe('code-highlight-engine', () => {
  it('maps Monaco Monarch token types to shared theme token classes', () => {
    expect(mapMonacoTokenType('keyword.cs')).toBe('wb-tok-keyword');
    expect(mapMonacoTokenType('comment.sql')).toBe('wb-tok-comment');
    expect(mapMonacoTokenType('string.key.json')).toBe('wb-tok-attr');
    expect(mapMonacoTokenType('string.value.json')).toBe('wb-tok-string');
    expect(mapMonacoTokenType('string.cs')).toBe('wb-tok-string');
    expect(mapMonacoTokenType('number.hex.cs')).toBe('wb-tok-number');
    expect(mapMonacoTokenType('type.identifier.cs')).toBe('wb-tok-type');
    expect(mapMonacoTokenType('variable.predefined.ps1')).toBe('wb-tok-variable');
    expect(mapMonacoTokenType('attribute.name.html')).toBe('wb-tok-attr');
    expect(mapMonacoTokenType('attribute.value.html')).toBe('wb-tok-string');
    expect(mapMonacoTokenType('delimiter.curly.json')).toBe('wb-tok-operator');
    expect(mapMonacoTokenType('identifier.cs')).toBe('');
    expect(mapMonacoTokenType('')).toBe('');
  });

  it('slices per-line tokens, coalesces adjacent spans, and preserves newlines', () => {
    const code = 'var x = 1;\n// hi';
    const lines = splitLinesForHighlight(code);
    const result = tokensFromMonacoLines(lines, [
      [
        { offset: 0, type: 'keyword.cs' },
        { offset: 3, type: '' },
        { offset: 4, type: 'identifier.cs' },
        { offset: 5, type: '' },
        { offset: 6, type: 'delimiter.cs' },
        { offset: 7, type: '' },
        { offset: 8, type: 'number.cs' },
        { offset: 9, type: 'delimiter.cs' },
      ],
      [{ offset: 0, type: 'comment.cs' }],
    ]);

    expect(result.map((t) => t.text).join('')).toBe(code);
    expect(result[0]).toEqual({ text: 'var', cls: 'wb-tok-keyword' });
    expect(result[1]).toEqual({ text: ' x ', cls: '' });
    expect(result[2]).toEqual({ text: '=', cls: 'wb-tok-operator' });
    expect(result[4]).toEqual({ text: '1', cls: 'wb-tok-number' });
    expect(result[5]).toEqual({ text: ';', cls: 'wb-tok-operator' });
    expect(result[6]).toEqual({ text: '\n', cls: '' });
    expect(result[7]).toEqual({ text: '// hi', cls: 'wb-tok-comment' });
  });

  it('strips token classes from whitespace-only slices', () => {
    const line = '   ';
    const result = tokensFromMonacoLines([line], [[{ offset: 0, type: 'string.cs' }]]);
    expect(result).toEqual([{ text: '   ', cls: '' }]);
  });

  it('falls back to plain text without loading Monaco when input exceeds MAX_HIGHLIGHT_CHARS', async () => {
    const oversized = 'a'.repeat(MAX_HIGHLIGHT_CHARS + 1);
    expect(getCachedHighlightTokens(oversized, 'json')).toEqual([{ text: oversized, cls: '' }]);
    expect(await highlightCodeWithMonaco(oversized, 'json')).toEqual([{ text: oversized, cls: '' }]);
  });
});
