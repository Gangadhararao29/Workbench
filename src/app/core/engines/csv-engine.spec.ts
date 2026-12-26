import { describe, it, expect } from 'vitest';
import {
  CSV_PRESETS,
  csvToJson,
  detectCsvDelimiter,
  detectCsvOrJsonFormat,
  jsonToCsv,
  normalizeCsv,
  parseCsvRows,
} from './csv-engine';

describe('csv-engine (RFC 4180)', () => {
  it('handles quoted values, embedded commas, escaped quotes, and embedded line breaks', () => {
    const csv = [
      'id,name,notes',
      '1,"Lovelace, Ada","Line 1\nLine ""2"" with, comma"',
      '2,"Hopper, Grace","Compiler pioneer"',
    ].join('\r\n');

    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toEqual(['1', 'Lovelace, Ada', 'Line 1\nLine "2" with, comma']);

    const { json, rowCount, headers } = csvToJson(csv);
    expect(rowCount).toBe(2);
    expect(headers).toEqual(['id', 'name', 'notes']);
    const parsed = JSON.parse(json);
    expect(parsed[0]).toEqual({
      id: 1,
      name: 'Lovelace, Ada',
      notes: 'Line 1\nLine "2" with, comma',
    });
  });

  it('supports custom delimiters and round-trips nested JSON back to RFC 4180 CSV', () => {
    const json = JSON.stringify([
      { id: 1, user: { name: 'Ada, A.', role: 'admin' }, bio: 'Hello "World"\nLine 2' },
    ]);

    const { csv, columns } = jsonToCsv(json, { flattenNested: true });
    expect(columns).toEqual(['id', 'user.name', 'user.role', 'bio']);
    expect(csv).toContain('"Ada, A."');
    expect(csv).toContain('"Hello ""World""\nLine 2"');

    const back = JSON.parse(csvToJson(csv).json);
    expect(back[0]).toEqual({
      id: 1,
      user: { name: 'Ada, A.', role: 'admin' },
      bio: 'Hello "World"\nLine 2',
    });

    const flatBack = JSON.parse(csvToJson(csv, { unflattenNested: false }).json);
    expect(flatBack[0]['user.name']).toBe('Ada, A.');
    expect(flatBack[0]['bio']).toBe('Hello "World"\nLine 2');
  });

  it('unflattens dot-notation headers into nested objects and guards collisions/prototype keys', () => {
    const csv = 'm.a,m.b,m.nested.x\n1,hello,true';
    expect(JSON.parse(csvToJson(csv).json)).toEqual([
      { m: { a: 1, b: 'hello', nested: { x: true } } },
    ]);

    const conflictCsv = 'm,m.a,__proto__.polluted\nscalar,2,bad';
    const parsed = JSON.parse(csvToJson(conflictCsv).json);
    expect(parsed[0]).toEqual({
      m: 'scalar',
      'm.a': 2,
      '__proto__.polluted': 'bad',
    });
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('supports indent, compact, and sortKeys options in csvToJson', () => {
    const csv = 'z,a\n1,2';
    expect(csvToJson(csv, { sortKeys: true, compact: true }).json).toBe('[{"a":2,"z":1}]');
    expect(csvToJson(csv, { indent: 4 }).json).toBe(JSON.stringify([{ z: 1, a: 2 }], null, 4));
  });

  it('normalizes CSV rows and detects JSON vs CSV formats', () => {
    expect(normalizeCsv('a,b\r\n1\r\n2,3')).toBe('a,b\n1,\n2,3');
    expect(detectCsvOrJsonFormat('[{"id":1}]')).toBe('json');
    expect(detectCsvOrJsonFormat('id,name\n1,Ada')).toBe('csv');
    expect(detectCsvOrJsonFormat('   ')).toBe('unknown');
  });

  it('has valid round-tripping presets', () => {
    for (const preset of CSV_PRESETS) {
      const { csv } = jsonToCsv(preset.json, { flattenNested: true });
      expect(csv).toBe(preset.csv);
      expect(() => JSON.parse(csvToJson(preset.csv).json)).not.toThrow();
    }
  });

  it('auto-detects semicolon/tab/pipe delimiters, preserves leading zeros, and deduplicates headers', () => {
    expect(detectCsvDelimiter('id;zip;big\n1;00123;9007199254740993')).toBe(';');
    expect(detectCsvDelimiter('id\tname\n1\tAda')).toBe('\t');

    const { json, headers } = csvToJson('id;zip;big;id\n1;00123;9007199254740993;extra', {
      delimiter: 'auto',
    });
    expect(headers).toEqual(['id', 'zip', 'big', 'id_2']);
    const parsed = JSON.parse(json);
    expect(parsed[0]).toEqual({
      id: 1,
      zip: '00123',
      big: '9007199254740993',
      id_2: 'extra',
    });
  });

  it('protects CSV formula cells and headers by default without changing numeric values', () => {
    const { csv } = jsonToCsv('[{"=header":"=SUM(1+1)","note":"  @SUM(1+1)","amount":-1}]');
    expect(csv).toBe("'=header,note,amount\n'=SUM(1+1),'  @SUM(1+1),-1");
  });

  it('preserves prototype-named JSON keys when converting flat CSV data', () => {
    const { csv, columns } = jsonToCsv('{"__proto__":"safe"}', { flattenNested: false });
    expect(columns).toEqual(['__proto__']);
    expect(csv).toBe('__proto__\nsafe');

    const parsed = JSON.parse(csvToJson('__proto__\nsafe', { unflattenNested: false }).json);
    expect(Object.prototype.hasOwnProperty.call(parsed[0], '__proto__')).toBe(true);
    expect(parsed[0]['__proto__']).toBe('safe');
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});


