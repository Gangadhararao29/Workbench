import { describe, expect, it } from 'vitest';
import {
  decodeCsharpStringLiteral,
  findMatchingBrace,
  parseCsharpBodyProperties,
  parsePositionalRecordProperties,
  splitCsharpParameters,
  stripCsharpComments,
} from './csharp-parser-utils';

describe('csharp-parser-utils', () => {
  it('preserves comment markers and braces inside C# raw strings', () => {
    const source = 'class Item { string Json = """{ // literal } """; int Id; }';
    const clean = stripCsharpComments(`${source} // real comment`);
    const openingBrace = clean.indexOf('{');

    expect(clean).toContain('// literal');
    expect(clean).not.toContain('real comment');
    const closingBrace = findMatchingBrace(clean, openingBrace);
    expect(clean[closingBrace]).toBe('}');
    expect(clean.slice(closingBrace + 1)).not.toContain('real comment');
  });

  it('keeps nested string literals inside interpolated expressions intact', () => {
    const clean = stripCsharpComments(
      'var text = $"{Format("// literal {", new { Value = "}" })}"; // real',
    );
    expect(clean).toContain('// literal {');
    expect(clean).not.toContain('// real');
  });

  it('splits positional record parameters without splitting commas in string defaults', () => {
    const parameters = splitCsharpParameters('string Name = "a,b", int Id');
    expect(parameters).toEqual(['string Name = "a,b"', 'int Id']);
    expect(parsePositionalRecordProperties('string Name = "a,b", int Id')).toMatchObject([
      { name: 'Name', type: 'string' },
      { name: 'Id', type: 'int' },
    ]);
  });

  it('decodes escaped C# attribute string values', () => {
    expect(decodeCsharpStringLiteral('"display\\\"name"')).toBe('display"name');
    expect(decodeCsharpStringLiteral('@"display""name"')).toBe('display"name');
  });

  it('normalizes verbatim identifiers from property declarations', () => {
    expect(parseCsharpBodyProperties('public string @class { get; set; }')).toMatchObject([
      { name: 'class', type: 'string' },
    ]);
  });
});
