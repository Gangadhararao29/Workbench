import { locateJsonError } from './json-engine';
import { formatSqlByMode } from './sql-formatter-engine';

export type JsonSqlDialect = 'tsql' | 'postgres' | 'mysql' | 'sqlite';
export type JsonSqlTab = 'insert' | 'update' | 'upsert';
export type JsonSqlOutputFormat = 'formatted' | 'compact' | 'minified';
export type JsonSqlUpsertStrategy = 'if_exists' | 'merge';
export type JsonSqlInsertGuard = 'none' | 'if_not_exists';

export interface JsonSqlColumn {
  name: string;
  inferredType: string;
  samplePreview: string;
  selectedInInsert: boolean;
  selectedInSet: boolean;
  selectedInWhere: boolean;
}

export interface JsonSqlParseResult {
  records: Record<string, unknown>[];
  columns: JsonSqlColumn[];
  error: string | null;
}

export interface JsonToSqlOptions {
  tableName: string;
  dialect: JsonSqlDialect;
  tab: JsonSqlTab;
  columns: JsonSqlColumn[];
  quoteIdentifiers?: boolean;
  insertGuard?: JsonSqlInsertGuard;
  upsertStrategy?: JsonSqlUpsertStrategy;
  outputFormat?: JsonSqlOutputFormat;
}

const ISO_DATE_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function inferColumnType(values: unknown[]): string {
  const nonNull = values.filter((v) => v !== null && v !== undefined);
  if (nonNull.length === 0) return 'NULL';

  if (nonNull.every((v) => typeof v === 'boolean')) {
    return 'BIT';
  }
  if (nonNull.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    if (nonNull.every((v) => Number.isInteger(v))) {
      const hasBigInt = nonNull.some((v) => {
        const n = v as number;
        return n < -2147483648 || n > 2147483647;
      });
      return hasBigInt ? 'BIGINT' : 'INT';
    }
    return 'DECIMAL';
  }
  if (nonNull.every((v) => typeof v === 'string' && ISO_DATE_RE.test(v.trim()))) {
    return 'DATETIME';
  }
  if (nonNull.every((v) => typeof v === 'object')) {
    return 'JSON';
  }
  return 'VARCHAR';
}

function formatSamplePreview(value: unknown): string {
  if (value === undefined) return '';
  if (value === null) return 'NULL';
  if (typeof value === 'object') {
    const raw = JSON.stringify(value);
    return raw.length > 48 ? `${raw.slice(0, 45)}...` : raw;
  }
  const str = String(value);
  return str.length > 48 ? `${str.slice(0, 45)}...` : str;
}

/**
 * Parses JSON text (object or array of objects) into normalized records and inferred SQL columns.
 */
export function parseJsonForSql(rawJson: string): JsonSqlParseResult {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return { records: [], columns: [], error: null };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const loc = locateJsonError(trimmed);
    return {
      records: [],
      columns: [],
      error: loc ? loc.message : (err as Error).message,
    };
  }

  let records: Record<string, unknown>[];
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return {
        records: [],
        columns: [],
        error: 'JSON array is empty. Provide at least one JSON object.',
      };
    }
    if (parsed.some((item) => !isPlainObject(item))) {
      return {
        records: [],
        columns: [],
        error: 'Every element in the JSON array must be a JSON object.',
      };
    }
    records = parsed as Record<string, unknown>[];
  } else if (isPlainObject(parsed)) {
    records = [parsed];
  } else {
    return {
      records: [],
      columns: [],
      error: 'Root JSON value must be an object or an array of objects.',
    };
  }

  const keyOrder: string[] = [];
  const seenKeys = new Set<string>();
  for (const record of records) {
    for (const key of Object.keys(record)) {
      if (FORBIDDEN_KEYS.has(key) || seenKeys.has(key)) continue;
      seenKeys.add(key);
      keyOrder.push(key);
    }
  }

  if (keyOrder.length === 0) {
    return {
      records,
      columns: [],
      error: 'JSON objects do not contain any properties to map to SQL columns.',
    };
  }

  const defaultKeyIndex = findDefaultWhereKeyIndex(keyOrder);

  const columns: JsonSqlColumn[] = keyOrder.map((name, idx) => {
    const values = records.map((rec) =>
      Object.prototype.hasOwnProperty.call(rec, name) ? rec[name] : undefined,
    );
    const firstDefined = values.find((v) => v !== undefined);
    const isDefaultKey = idx === defaultKeyIndex;

    return {
      name,
      inferredType: inferColumnType(values),
      samplePreview: formatSamplePreview(firstDefined),
      selectedInInsert: true,
      selectedInSet: !isDefaultKey,
      selectedInWhere: isDefaultKey,
    };
  });

  return { records, columns, error: null };
}

function findDefaultWhereKeyIndex(keys: string[]): number {
  const exactId = keys.findIndex((k) => /^id$/i.test(k));
  if (exactId !== -1) return exactId;
  const suffixId = keys.findIndex((k) => /_id$/i.test(k) || /Id$/.test(k));
  if (suffixId !== -1) return suffixId;
  return 0;
}

/**
 * Reconciles freshly parsed columns with previous user column selections so value edits
 * keep existing INSERT / SET / WHERE checkboxes intact.
 */
export function mergeJsonSqlColumns(
  parsedColumns: JsonSqlColumn[],
  previousColumns: JsonSqlColumn[],
): JsonSqlColumn[] {
  if (previousColumns.length === 0) return parsedColumns;
  const prevMap = new Map(previousColumns.map((col) => [col.name, col]));
  return parsedColumns.map((col) => {
    const existing = prevMap.get(col.name);
    if (!existing) return col;
    return {
      ...col,
      selectedInInsert: existing.selectedInInsert,
      selectedInSet: existing.selectedInSet,
      selectedInWhere: existing.selectedInWhere,
    };
  });
}

function stripIdentifierQuotes(part: string): string {
  const trimmed = part.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed.slice(1, -1).replace(/]]/g, ']');
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  if (trimmed.startsWith('`') && trimmed.endsWith('`')) {
    return trimmed.slice(1, -1).replace(/``/g, '`');
  }
  return trimmed;
}

export function formatSqlIdentifier(
  name: string,
  dialect: JsonSqlDialect,
  quoteIdentifiers = true,
): string {
  if (!quoteIdentifiers) return name;
  switch (dialect) {
    case 'tsql':
      return `[${name.replace(/]/g, ']]')}]`;
    case 'postgres':
    case 'sqlite':
      return `"${name.replace(/"/g, '""')}"`;
    case 'mysql':
      return `\`${name.replace(/`/g, '``')}\``;
  }
}

export function formatSqlTableName(
  tableName: string,
  dialect: JsonSqlDialect,
  quoteIdentifiers = true,
): string {
  const raw = tableName.trim() || 'TableName';
  const segments = raw
    .split('.')
    .map(stripIdentifierQuotes)
    .filter((seg) => seg.length > 0);
  if (segments.length === 0) {
    return formatSqlIdentifier('TableName', dialect, quoteIdentifiers);
  }
  return segments
    .map((seg) => formatSqlIdentifier(seg, dialect, quoteIdentifiers))
    .join('.');
}

export function formatJsonValueToSql(value: unknown, dialect: JsonSqlDialect): string {
  if (value === null || value === undefined) return 'NULL';

  if (typeof value === 'boolean') {
    if (dialect === 'postgres') return value ? 'TRUE' : 'FALSE';
    return value ? '1' : '0';
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'NULL';
  }

  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  const escaped =
    dialect === 'mysql'
      ? str.replace(/\\/g, '\\\\').replace(/'/g, "''")
      : str.replace(/'/g, "''");
  return `${dialect === 'tsql' ? 'N' : ''}'${escaped}'`;
}

function formatWherePredicate(
  columnName: string,
  value: unknown,
  dialect: JsonSqlDialect,
  quoteIdentifiers: boolean,
): string {
  const ident = formatSqlIdentifier(columnName, dialect, quoteIdentifiers);
  const literal = formatJsonValueToSql(value, dialect);
  if (literal === 'NULL') {
    return `${ident} IS NULL`;
  }
  return `${ident} = ${literal}`;
}

function getRecordValue(record: Record<string, unknown>, columnName: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, columnName) ? record[columnName] : null;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function buildInsertSql(
  records: Record<string, unknown>[],
  options: Required<
    Pick<
      JsonToSqlOptions,
      'tableName' | 'dialect' | 'columns' | 'quoteIdentifiers' | 'insertGuard'
    >
  >,
): string {
  const { tableName, dialect, columns, quoteIdentifiers, insertGuard } = options;
  const table = formatSqlTableName(tableName, dialect, quoteIdentifiers);
  const insCols = columns.filter((c) => c.selectedInInsert);
  const whereCols = columns.filter((c) => c.selectedInWhere);

  if (insCols.length === 0) {
    if (dialect === 'mysql') {
      return `-- No columns selected for INSERT.\nINSERT INTO ${table} () VALUES ();`;
    }
    return `-- No columns selected for INSERT.\nINSERT INTO ${table} DEFAULT VALUES;`;
  }

  const colListInline = insCols
    .map((c) => formatSqlIdentifier(c.name, dialect, quoteIdentifiers))
    .join(', ');
  const colListMultiline = insCols
    .map((c) => `    ${formatSqlIdentifier(c.name, dialect, quoteIdentifiers)}`)
    .join(',\n');
  const checkCols = whereCols.length > 0 ? whereCols : [insCols[0]];

  if (insertGuard === 'if_not_exists' && dialect === 'tsql') {
    return records
      .map((record) => {
        const rowVals = insCols.map((c) =>
          formatJsonValueToSql(getRecordValue(record, c.name), dialect),
        );
        const checkCondition = checkCols
          .map((c) =>
            formatWherePredicate(c.name, getRecordValue(record, c.name), dialect, quoteIdentifiers),
          )
          .join(' AND ');
        return (
          `IF NOT EXISTS (\n    SELECT 1 FROM ${table} WHERE ${checkCondition}\n)\n` +
          `BEGIN\n    INSERT INTO ${table} (${colListInline})\n    VALUES (${rowVals.join(', ')});\nEND`
        );
      })
      .join('\n\n');
  }

  const rowTuples = records.map((record) => {
    const vals = insCols.map((c) =>
      formatJsonValueToSql(getRecordValue(record, c.name), dialect),
    );
    return `    (${vals.join(', ')})`;
  });

  const chunks = dialect === 'tsql' ? chunkArray(rowTuples, 1000) : [rowTuples];

  return chunks
    .map((chunk) => {
      const valuesBlock = chunk.join(',\n');
      if (insertGuard === 'if_not_exists') {
        if (dialect === 'mysql') {
          return `INSERT IGNORE INTO ${table} (${colListInline})\nVALUES\n${valuesBlock};`;
        }
        if (dialect === 'sqlite') {
          return `INSERT OR IGNORE INTO ${table} (${colListInline})\nVALUES\n${valuesBlock};`;
        }
        if (dialect === 'postgres') {
          const conflictCols = checkCols
            .map((c) => formatSqlIdentifier(c.name, dialect, quoteIdentifiers))
            .join(', ');
          return `INSERT INTO ${table} (${colListInline})\nVALUES\n${valuesBlock}\nON CONFLICT (${conflictCols}) DO NOTHING;`;
        }
      }

      if (records.length === 1) {
        const singleVals = insCols
          .map((c) => `    ${formatJsonValueToSql(getRecordValue(records[0], c.name), dialect)}`)
          .join(',\n');
        return `INSERT INTO ${table} (\n${colListMultiline}\n)\nVALUES (\n${singleVals}\n);`;
      }

      return `INSERT INTO ${table} (\n${colListMultiline}\n)\nVALUES\n${valuesBlock};`;
    })
    .join('\n\n');
}

function buildUpdateSql(
  records: Record<string, unknown>[],
  options: Required<
    Pick<JsonToSqlOptions, 'tableName' | 'dialect' | 'columns' | 'quoteIdentifiers'>
  >,
): string {
  const { tableName, dialect, columns, quoteIdentifiers } = options;
  const table = formatSqlTableName(tableName, dialect, quoteIdentifiers);
  const setCols = columns.filter((c) => c.selectedInSet);
  const whereCols = columns.filter((c) => c.selectedInWhere);

  if (setCols.length === 0) {
    return '-- No columns selected for UPDATE SET.';
  }
  if (whereCols.length === 0) {
    return '-- BLOCKED: Select at least one WHERE column before generating an UPDATE.';
  }

  return records
    .map((record) => {
      const setClauses = setCols
        .map(
          (c) =>
            `    ${formatSqlIdentifier(c.name, dialect, quoteIdentifiers)} = ${formatJsonValueToSql(
              getRecordValue(record, c.name),
              dialect,
            )}`,
        )
        .join(',\n');

      const wherePreds = whereCols.map((c) =>
        formatWherePredicate(c.name, getRecordValue(record, c.name), dialect, quoteIdentifiers),
      );
      const whereClause = `\nWHERE ${wherePreds.join('\n  AND ')}`;

      return `UPDATE ${table}\nSET\n${setClauses}${whereClause};`;
    })
    .join('\n\n');
}

function buildUpsertSql(
  records: Record<string, unknown>[],
  options: Required<
    Pick<
      JsonToSqlOptions,
      'tableName' | 'dialect' | 'columns' | 'quoteIdentifiers' | 'upsertStrategy'
    >
  >,
): string {
  const { tableName, dialect, columns, quoteIdentifiers, upsertStrategy } = options;
  const table = formatSqlTableName(tableName, dialect, quoteIdentifiers);
  const insCols = columns.filter((c) => c.selectedInInsert);
  const setCols = columns.filter((c) => c.selectedInSet);
  const whereCols = columns.filter((c) => c.selectedInWhere);

  if (insCols.length === 0) {
    return '-- No columns selected for UPSERT INSERT.';
  }
  if (whereCols.length === 0) {
    return '-- BLOCKED: Select at least one WHERE / match key column before generating an UPSERT.';
  }

  if (dialect !== 'tsql') {
    const upsertInsCols = Array.from(
      new Map([...whereCols, ...insCols].map((c) => [c.name, c])).values(),
    );
    const colList = upsertInsCols
      .map((c) => formatSqlIdentifier(c.name, dialect, quoteIdentifiers))
      .join(', ');
    const valuesBlock = records
      .map((record) => {
        const vals = upsertInsCols.map((c) =>
          formatJsonValueToSql(getRecordValue(record, c.name), dialect),
        );
        return `    (${vals.join(', ')})`;
      })
      .join(',\n');

    if (dialect === 'mysql') {
      if (setCols.length === 0) {
        return `INSERT IGNORE INTO ${table} (${colList})\nVALUES\n${valuesBlock};`;
      }
      const assignments = setCols.map((c) => {
        const ident = formatSqlIdentifier(c.name, dialect, quoteIdentifiers);
        return `${ident} = VALUES(${ident})`;
      });
      return `INSERT INTO ${table} (${colList})\nVALUES\n${valuesBlock}\nON DUPLICATE KEY UPDATE ${assignments.join(', ')};`;
    }

    const conflictCols = whereCols
      .map((c) => formatSqlIdentifier(c.name, dialect, quoteIdentifiers))
      .join(', ');
    const assignments = setCols.map((c) => {
      const ident = formatSqlIdentifier(c.name, dialect, quoteIdentifiers);
      return `${ident} = EXCLUDED.${ident}`;
    });
    const conflictAction = assignments.length
      ? `DO UPDATE SET ${assignments.join(', ')}`
      : 'DO NOTHING';

    return `INSERT INTO ${table} (${colList})\nVALUES\n${valuesBlock}\nON CONFLICT (${conflictCols}) ${conflictAction};`;
  }

  // T-SQL
  if (upsertStrategy === 'merge') {
    const onCondition = whereCols
      .map((k) => {
        const ident = formatSqlIdentifier(k.name, dialect, quoteIdentifiers);
        return `Target.${ident} = Source.${ident}`;
      })
      .join(' AND ');

    const setClauses = setCols
      .map((c) => {
        const ident = formatSqlIdentifier(c.name, dialect, quoteIdentifiers);
        return `    Target.${ident} = Source.${ident}`;
      })
      .join(',\n');

    const insNames = insCols
      .map((c) => formatSqlIdentifier(c.name, dialect, quoteIdentifiers))
      .join(', ');
    const insValues = insCols
      .map((c) => `Source.${formatSqlIdentifier(c.name, dialect, quoteIdentifiers)}`)
      .join(', ');
    const matchedClause = setClauses ? `WHEN MATCHED THEN\n    UPDATE SET\n${setClauses}\n` : '';

    const sourceCols = Array.from(
      new Map([...whereCols, ...insCols, ...setCols].map((c) => [c.name, c])).values(),
    );
    const sourceColNames = sourceCols
      .map((c) => formatSqlIdentifier(c.name, dialect, quoteIdentifiers))
      .join(', ');

    if (records.length === 1) {
      const sourceSelect = sourceCols
        .map(
          (c) =>
            `${formatJsonValueToSql(
              getRecordValue(records[0], c.name),
              dialect,
            )} AS ${formatSqlIdentifier(c.name, dialect, quoteIdentifiers)}`,
        )
        .join(', ');
      return (
        `MERGE INTO ${table} AS Target\n` +
        `USING (SELECT ${sourceSelect}) AS Source\n` +
        `ON (${onCondition})\n` +
        matchedClause +
        `WHEN NOT MATCHED THEN\n` +
        `    INSERT (${insNames})\n` +
        `    VALUES (${insValues});`
      );
    }

    const rowTuples = records.map((record) => {
      const vals = sourceCols.map((c) =>
        formatJsonValueToSql(getRecordValue(record, c.name), dialect),
      );
      return `    (${vals.join(', ')})`;
    });

    return chunkArray(rowTuples, 1000)
      .map(
        (chunk) =>
          `MERGE INTO ${table} AS Target\n` +
          `USING (\n    VALUES\n${chunk.join(',\n')}\n) AS Source (${sourceColNames})\n` +
          `ON (${onCondition})\n` +
          matchedClause +
          `WHEN NOT MATCHED THEN\n` +
          `    INSERT (${insNames})\n` +
          `    VALUES (${insValues});`,
      )
      .join('\n\n');
  }

  // T-SQL IF EXISTS ... UPDATE ... ELSE ... INSERT ...
  const insNames = insCols
    .map((c) => formatSqlIdentifier(c.name, dialect, quoteIdentifiers))
    .join(', ');

  return records
    .map((record) => {
      const checkPreds = whereCols.map((c) =>
        formatWherePredicate(c.name, getRecordValue(record, c.name), dialect, quoteIdentifiers),
      );
      const checkCondition = checkPreds.join(' AND ');
      const whereClause = checkPreds.join('\n      AND ');

      const setClauses = setCols
        .map(
          (c) =>
            `        ${formatSqlIdentifier(c.name, dialect, quoteIdentifiers)} = ${formatJsonValueToSql(
              getRecordValue(record, c.name),
              dialect,
            )}`,
        )
        .join(',\n');

      const insValues = insCols
        .map((c) => formatJsonValueToSql(getRecordValue(record, c.name), dialect))
        .join(', ');

      const updateBranch = setClauses
        ? `    UPDATE ${table}\n    SET\n${setClauses}\n    WHERE ${whereClause};\n`
        : `    -- No SET columns selected for UPDATE branch.\n`;

      return (
        `IF EXISTS (\n    SELECT 1 FROM ${table} WHERE ${checkCondition}\n)\n` +
        `BEGIN\n` +
        updateBranch +
        `END\n` +
        `ELSE\n` +
        `BEGIN\n` +
        `    INSERT INTO ${table} (${insNames})\n` +
        `    VALUES (${insValues});\n` +
        `END`
      );
    })
    .join('\n\n');
}

/**
 * Generates raw (unformatted) SQL for the requested operation tab and options.
 */
export function buildRawSqlFromJson(
  records: Record<string, unknown>[],
  options: JsonToSqlOptions,
): string {
  if (records.length === 0 || options.columns.length === 0) {
    return '-- Paste a valid JSON object or array of objects to generate SQL.';
  }

  const normalized = {
    tableName: options.tableName,
    dialect: options.dialect,
    columns: options.columns,
    quoteIdentifiers: options.quoteIdentifiers ?? true,
    insertGuard: options.insertGuard ?? 'none',
    upsertStrategy: options.upsertStrategy ?? 'if_exists',
  };

  switch (options.tab) {
    case 'insert':
      return buildInsertSql(records, normalized);
    case 'update':
      return buildUpdateSql(records, normalized);
    case 'upsert':
      return buildUpsertSql(records, normalized);
  }
}

/**
 * Generates and formats SQL from parsed JSON records using the Workbench SQL formatter engine.
 */
export function generateSqlFromJson(
  records: Record<string, unknown>[],
  options: JsonToSqlOptions,
): string {
  const rawSql = buildRawSqlFromJson(records, options);
  const format = options.outputFormat ?? 'formatted';
  return formatSqlByMode(rawSql, format, options.dialect);
}

export const SAMPLE_JSON_TO_SQL = JSON.stringify(
  [
    {
      id: 1,
      username: 'ada_lovelace',
      email: 'ada@analytical.org',
      isActive: true,
      balance: 250.75,
      notes: null,
    },
    {
      id: 2,
      username: 'grace_hopper',
      email: 'grace@compiler.org',
      isActive: false,
      balance: 180.0,
      notes: "Quoted 'text' sample",
    },
  ],
  null,
  2,
);
