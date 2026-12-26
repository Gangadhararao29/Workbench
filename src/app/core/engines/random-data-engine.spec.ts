import { describe, it, expect } from 'vitest';
import { generateRandomString, generateSampleDataset } from './random-data-engine';

describe('random-data-engine', () => {
  it('generates configurable JSON, CSV, and SQL sample datasets', () => {
    const fields = [
      { name: 'id', kind: 'uuid' as const },
      { name: 'name', kind: 'fullName' as const },
      { name: 'amount', kind: 'decimal' as const, min: 10, max: 100 },
    ];

    const json = JSON.parse(generateSampleDataset(fields, 5, 'json'));
    expect(json).toHaveLength(5);
    expect(typeof json[0].id).toBe('string');
    expect(json[0].amount).toBeGreaterThanOrEqual(10);

    const sql = generateSampleDataset(fields, 2, 'sql', 'Orders');
    expect(sql).toContain('INSERT INTO Orders (id, name, amount) VALUES');
  });

  it('generates array fields with configurable item type and length', () => {
    const fields = [
      { name: 'id', kind: 'uuid' as const },
      { name: 'tags', kind: 'array' as const, arrayItemKind: 'slug' as const, arrayLength: 4 },
      { name: 'scores', kind: 'array' as const, arrayItemKind: 'integer' as const, arrayLength: 3, min: 1, max: 10 },
    ];

    const rows = JSON.parse(generateSampleDataset(fields, 2, 'json'));
    expect(rows).toHaveLength(2);
    expect(Array.isArray(rows[0].tags)).toBe(true);
    expect(rows[0].tags).toHaveLength(4);
    expect(rows[0].scores).toHaveLength(3);
    expect(rows[0].scores.every((n: number) => typeof n === 'number' && n >= 1 && n <= 10)).toBe(true);

    const sql = generateSampleDataset(fields, 1, 'sql', 'Profiles');
    expect(sql).toContain('INSERT INTO Profiles (id, tags, scores) VALUES');
    expect(sql).toContain('[');
  });

  it('rejects unsafe SQL identifiers and preserves prototype-named JSON fields', () => {
    const fields = [
      { name: '__proto__', kind: 'slug' as const },
      { name: 'name"); DROP TABLE users;--', kind: 'fullName' as const },
    ];
    const json = JSON.parse(generateSampleDataset(fields, 1, 'json'));
    expect(Object.keys(json[0])).toContain('__proto__');

    expect(() =>
      generateSampleDataset(fields, 1, 'sql', 'Users; DROP TABLE users;--'),
    ).toThrow(/SQL table and column names/);
    expect(() =>
      generateSampleDataset([{ name: 'name); DROP TABLE users;--', kind: 'fullName' }], 1, 'sql'),
    ).toThrow(/SQL table and column names/);
    expect(generateSampleDataset([{ name: '__proto__', kind: 'slug' }], 1, 'sql')).toContain(
      'INSERT INTO SampleRecords (__proto__)',
    );
  });

  it('generates random strings matching requested length', () => {
    const token = generateRandomString(32, { upper: true, lower: true, digits: true, symbols: false });
    expect(token).toHaveLength(32);
    expect(token).toMatch(/^[A-Za-z0-9]+$/);
  });
});

