import { formatJson } from './json-engine';

export type SqlToJsonOutputFormat = 'pretty' | 'minified';

export interface SqlToJsonOptions {
  firstRowAsHeaders?: boolean;
  outputFormat?: SqlToJsonOutputFormat;
  indent?: number;
  trimValues?: boolean;
}

export interface SqlToJsonResult {
  json: string;
  headers: string[];
  rowCount: number;
  columnCount: number;
  duplicateHeaders: string[];
  error: string | null;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Splits tab-separated SQL result-grid text (such as SSMS "Copy with Headers") into rows and cells.
 */
export function parseTabSeparatedGrid(raw: string): string[][] {
  const clean = raw.replace(/^\uFEFF/, '');
  if (!clean.trim()) return [];

  const lines = clean.split(/\r\n|\n|\r/);
  while (lines.length > 0 && lines[0].trim() === '') {
    lines.shift();
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines.map((line) => line.split('\t'));
}

/**
 * Converts an SSMS/TSV cell string into a typed JSON value:
 * - "NULL" (case-insensitive) -> null
 * - "" (empty) -> ""
 * - "true" / "false" (case-insensitive) -> boolean
 * - valid finite numbers (preserving leading-zero IDs and unsafe BigInts as strings) -> number
 * - everything else -> string
 */
export function parseSqlCellValue(rawCell: string, trimValues = false): unknown {
  if (rawCell === '') return '';

  const trimmed = rawCell.trim();
  if (trimmed === '') {
    return trimValues ? '' : rawCell;
  }

  if (trimmed.toUpperCase() === 'NULL') {
    return null;
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;

  if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    // Preserve leading-zero strings like "00123" or "-01"
    if (/^-?0\d+$/.test(trimmed)) {
      return trimValues ? trimmed : rawCell;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return trimValues ? trimmed : rawCell;
    }
    // Preserve integers outside JS safe integer range as strings
    if (!trimmed.includes('.') && !/[eE]/.test(trimmed) && !Number.isSafeInteger(num)) {
      return trimValues ? trimmed : rawCell;
    }
    return num;
  }

  return trimValues ? trimmed : rawCell;
}

/**
 * Validates headers for duplicates (after trimming) and returns unique duplicate names found.
 */
export function findDuplicateHeaders(headers: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const header of headers) {
    if (seen.has(header)) {
      duplicates.add(header);
    } else {
      seen.add(header);
    }
  }

  return Array.from(duplicates);
}

/**
 * Converts tab-separated SQL result-grid data (e.g., SSMS Copy with Headers) into a JSON array of objects.
 */
export function convertSqlGridToJson(
  rawInput: string,
  options: SqlToJsonOptions = {},
): SqlToJsonResult {
  const firstRowAsHeaders = options.firstRowAsHeaders ?? true;
  const outputFormat = options.outputFormat ?? 'pretty';
  const indent = options.indent ?? 2;
  const trimValues = options.trimValues ?? false;

  const rows = parseTabSeparatedGrid(rawInput);
  if (rows.length === 0) {
    return {
      json: '',
      headers: [],
      rowCount: 0,
      columnCount: 0,
      duplicateHeaders: [],
      error: null,
    };
  }

  let headers: string[];
  let dataRows: string[][];

  if (firstRowAsHeaders) {
    const rawHeaders = rows[0].map((cell, idx) => {
      const trimmed = cell.trim();
      return trimmed.length > 0 ? trimmed : `column_${idx + 1}`;
    });

    const duplicateHeaders = findDuplicateHeaders(rawHeaders);
    if (duplicateHeaders.length > 0) {
      const quoted = duplicateHeaders.map((h) => `"${h}"`).join(', ');
      return {
        json: '',
        headers: rawHeaders,
        rowCount: Math.max(0, rows.length - 1),
        columnCount: rawHeaders.length,
        duplicateHeaders,
        error: `Duplicate column header(s) detected: ${quoted}. Rename duplicate columns or turn off "First row is header".`,
      };
    }

    headers = rawHeaders;
    dataRows = rows.slice(1);
  } else {
    const maxCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
    headers = Array.from({ length: maxCols }, (_, idx) => `column_${idx + 1}`);
    dataRows = rows;
  }

  const maxRowCols = dataRows.reduce((max, row) => Math.max(max, row.length), headers.length);
  const effectiveHeaders = [...headers];
  for (let i = headers.length; i < maxRowCols; i++) {
    effectiveHeaders.push(`column_${i + 1}`);
  }

  const objects = dataRows.map((row) => {
    const record: Record<string, unknown> = {};
    for (let i = 0; i < effectiveHeaders.length; i++) {
      const key = effectiveHeaders[i];
      if (FORBIDDEN_KEYS.has(key)) continue;
      const cell = i < row.length ? row[i] : '';
      record[key] = parseSqlCellValue(cell, trimValues);
    }
    return record;
  });

  const json = formatJson(objects, {
    compact: outputFormat === 'minified',
    indent,
  });

  return {
    json,
    headers: effectiveHeaders,
    rowCount: objects.length,
    columnCount: effectiveHeaders.length,
    duplicateHeaders: [],
    error: null,
  };
}

export const SAMPLE_SQL_TO_JSON_INPUT = [
  'Id\tUsername\tEmail\tBalance\tIsActive\tNotes',
  '1\tada_lovelace\tada@analytical.org\t250.75\ttrue\tNULL',
  '2\tgrace_hopper\tgrace@compiler.org\t180\tfalse\t',
  '3\talan_turing\talan@bletchley.org\t0\tTRUE\tPioneer',
].join('\n');
