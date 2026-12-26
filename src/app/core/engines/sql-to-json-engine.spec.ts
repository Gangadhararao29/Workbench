import { describe, expect, it } from 'vitest';
import {
  convertSqlGridToJson,
  findDuplicateHeaders,
  parseSqlCellValue,
  parseTabSeparatedGrid,
} from './sql-to-json-engine';

describe('sql-to-json-engine', () => {
  describe('parseTabSeparatedGrid', () => {
    it('parses CRLF and LF tab-separated SSMS grid output and strips BOM', () => {
      const input = '\uFEFFId\tName\r\n1\tAda\r\n2\tGrace\r\n';
      expect(parseTabSeparatedGrid(input)).toEqual([
        ['Id', 'Name'],
        ['1', 'Ada'],
        ['2', 'Grace'],
      ]);
    });

    it('returns empty array for empty or whitespace-only input', () => {
      expect(parseTabSeparatedGrid('')).toEqual([]);
      expect(parseTabSeparatedGrid('   \r\n  ')).toEqual([]);
    });
  });

  describe('parseSqlCellValue', () => {
    it('handles NULL, empty strings, booleans, numbers, and strings accurately', () => {
      expect(parseSqlCellValue('NULL')).toBeNull();
      expect(parseSqlCellValue('null')).toBeNull();
      expect(parseSqlCellValue('')).toBe('');
      expect(parseSqlCellValue('true')).toBe(true);
      expect(parseSqlCellValue('FALSE')).toBe(false);
      expect(parseSqlCellValue('42')).toBe(42);
      expect(parseSqlCellValue('-12.5')).toBe(-12.5);
      expect(parseSqlCellValue('0')).toBe(0);
      expect(parseSqlCellValue('1')).toBe(1);
      // Preserves leading-zero identifiers and oversized integers as strings
      expect(parseSqlCellValue('00123')).toBe('00123');
      expect(parseSqlCellValue('9007199254740993')).toBe('9007199254740993');
      expect(parseSqlCellValue('9007199254740992.0')).toBe('9007199254740992.0');
      expect(parseSqlCellValue('9.007199254740993e15')).toBe('9.007199254740993e15');
      expect(parseSqlCellValue('Ada Lovelace')).toBe('Ada Lovelace');
    });
  });

  describe('convertSqlGridToJson', () => {
    it('converts SSMS tab-separated data with headers into a pretty JSON array of objects', () => {
      const tsv = [
        'Id\tName\tBalance\tIsActive\tNote',
        '1\tAda\t120.5\ttrue\tNULL',
        '2\tGrace\t0\tfalse\t',
      ].join('\n');

      const result = convertSqlGridToJson(tsv);
      expect(result.error).toBeNull();
      expect(result.rowCount).toBe(2);
      expect(result.columnCount).toBe(5);
      expect(result.headers).toEqual(['Id', 'Name', 'Balance', 'IsActive', 'Note']);
      expect(JSON.parse(result.json)).toEqual([
        { Id: 1, Name: 'Ada', Balance: 120.5, IsActive: true, Note: null },
        { Id: 2, Name: 'Grace', Balance: 0, IsActive: false, Note: '' },
      ]);
      expect(result.json).toContain('\n');
    });

    it('supports minified output format', () => {
      const tsv = 'Id\tName\n1\tAda';
      const result = convertSqlGridToJson(tsv, { outputFormat: 'minified' });
      expect(result.error).toBeNull();
      expect(result.json).toBe('[{"Id":1,"Name":"Ada"}]');
    });

    it('validates duplicate headers and reports a clear error', () => {
      const tsv = 'Id\tName\tName\n1\tAda\tAdmin';
      const result = convertSqlGridToJson(tsv);
      expect(result.error).toContain('Duplicate column header');
      expect(result.error).toContain('"Name"');
      expect(result.duplicateHeaders).toEqual(['Name']);
      expect(result.json).toBe('');

      expect(findDuplicateHeaders(['Id', 'Name', '(No column name)', '(No column name)'])).toEqual([
        '(No column name)',
      ]);
    });

    it('supports firstRowAsHeaders = false using generated column keys', () => {
      const tsv = '1\tAda\ttrue\n2\tGrace\tNULL';
      const result = convertSqlGridToJson(tsv, { firstRowAsHeaders: false });
      expect(result.error).toBeNull();
      expect(result.rowCount).toBe(2);
      expect(JSON.parse(result.json)).toEqual([
        { column_1: 1, column_2: 'Ada', column_3: true },
        { column_1: 2, column_2: 'Grace', column_3: null },
      ]);
    });

    it('handles header-only input as an empty array', () => {
      const result = convertSqlGridToJson('Id\tName\tEmail');
      expect(result.error).toBeNull();
      expect(result.rowCount).toBe(0);
      expect(result.json).toBe('[]');
    });

    it('pads missing trailing cells as empty string', () => {
      const tsv = 'Id\tName\tNote\n1\tAda';
      const result = convertSqlGridToJson(tsv);
      expect(result.error).toBeNull();
      expect(JSON.parse(result.json)).toEqual([{ Id: 1, Name: 'Ada', Note: '' }]);
    });

    it('preserves headers that would otherwise mutate or shadow object properties', () => {
      const result = convertSqlGridToJson('__proto__\tconstructor\tprototype\npolluted\tvalue\tsafe');

      expect(result.error).toBeNull();
      const parsed = JSON.parse(result.json);
      expect(Object.prototype.hasOwnProperty.call(parsed[0], '__proto__')).toBe(true);
      expect(parsed).toEqual([
        JSON.parse('{"__proto__":"polluted","constructor":"value","prototype":"safe"}'),
      ]);
    });
  });
});
