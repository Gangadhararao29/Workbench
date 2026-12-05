import { formatJson } from './json-engine';

export interface CsvParseOptions {
  delimiter?: string;
  hasHeader?: boolean;
  inferTypes?: boolean;
  trimFields?: boolean;
  indent?: number;
  compact?: boolean;
  sortKeys?: boolean;
}

export interface JsonToCsvOptions {
  delimiter?: string;
  includeHeader?: boolean;
  flattenNested?: boolean;
  escapeFormulaInjection?: boolean;
}

export interface CsvPreset {
  name: string;
  description: string;
  json: string;
  csv: string;
}

/**
 * RFC 4180 state-machine CSV parser supporting quoted fields, escaped quotes (""),
 * embedded commas, and embedded CR/LF line breaks.
 */
export function parseCsvRows(input: string, delimiter = ','): string[][] {
  const clean = input.replace(/^\uFEFF/, '');
  if (!clean) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStartedWithQuote = false;
  let i = 0;

  while (i < clean.length) {
    const ch = clean[i];

    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }

    if (ch === '"' && field.length === 0 && !fieldStartedWithQuote) {
      inQuotes = true;
      fieldStartedWithQuote = true;
      i++;
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStartedWithQuote = false;
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      fieldStartedWithQuote = false;
      if (ch === '\r' && clean[i + 1] === '\n') {
        i += 2;
      } else {
        i++;
      }
      continue;
    }

    field += ch;
    i++;
  }

  if (field.length > 0 || row.length > 0 || fieldStartedWithQuote) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function inferPrimitive(value: string): unknown {
  const trimmed = value.trim();
  if (trimmed === '') return '';
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return value;
}

export function csvToJson(
  csvText: string,
  options: CsvParseOptions = {},
): { json: string; rowCount: number; headers: string[] } {
  const delimiter = options.delimiter ?? ',';
  const hasHeader = options.hasHeader ?? true;
  const inferTypes = options.inferTypes ?? true;
  const trimFields = options.trimFields ?? false;

  const rawRows = parseCsvRows(csvText, delimiter).filter(
    (r) => !(r.length === 1 && r[0] === ''),
  );
  if (rawRows.length === 0) {
    return { json: '[]', rowCount: 0, headers: [] };
  }

  const normalize = (v: string) => (trimFields ? v.trim() : v);

  if (!hasHeader) {
    const data = rawRows.map((r) =>
      r.map((cell) => {
        const val = normalize(cell);
        return inferTypes ? inferPrimitive(val) : val;
      }),
    );
    return {
      json: formatJson(data, {
        indent: options.indent ?? 2,
        compact: options.compact,
        sortKeys: options.sortKeys,
      }),
      rowCount: data.length,
      headers: [],
    };
  }

  const headers = rawRows[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  const objects = rawRows.slice(1).map((r) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      const rawCell = r[idx] ?? '';
      const val = normalize(rawCell);
      obj[h] = inferTypes ? inferPrimitive(val) : val;
    });
    return obj;
  });

  return {
    json: formatJson(objects, {
      indent: options.indent ?? 2,
      compact: options.compact,
      sortKeys: options.sortKeys,
    }),
    rowCount: objects.length,
    headers,
  };
}

function flattenObject(
  obj: Record<string, unknown>,
  prefix = '',
  out: Record<string, unknown> = {},
): Record<string, unknown> {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      flattenObject(v as Record<string, unknown>, key, out);
    } else if (Array.isArray(v)) {
      out[key] = v.map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item ?? ''))).join('; ');
    } else {
      out[key] = v;
    }
  }
  return out;
}

function escapeCsvCell(
  value: unknown,
  delimiter: string,
  escapeFormulaInjection: boolean,
): string {
  if (value === null || value === undefined) return '';
  let str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (escapeFormulaInjection && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function jsonToCsv(
  rawJson: string,
  options: JsonToCsvOptions = {},
): { csv: string; rowCount: number; columns: string[] } {
  const delimiter = options.delimiter ?? ',';
  const includeHeader = options.includeHeader ?? true;
  const flattenNested = options.flattenNested ?? true;
  const escapeFormulaInjection = options.escapeFormulaInjection ?? false;

  const parsed = JSON.parse(rawJson);
  const items: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
  if (items.length === 0) {
    return { csv: '', rowCount: 0, columns: [] };
  }

  // Handle array of arrays
  if (Array.isArray(items[0])) {
    const csv = (items as unknown[][])
      .map((row) =>
        row.map((cell) => escapeCsvCell(cell, delimiter, escapeFormulaInjection)).join(delimiter),
      )
      .join('\n');
    return { csv, rowCount: items.length, columns: [] };
  }

  const normalizedRows = items.map((item) => {
    if (!item || typeof item !== 'object') return { value: item };
    return flattenNested
      ? flattenObject(item as Record<string, unknown>)
      : (item as Record<string, unknown>);
  });

  const colSet = new Set<string>();
  for (const row of normalizedRows) {
    for (const k of Object.keys(row)) colSet.add(k);
  }
  const columns = Array.from(colSet);

  const lines: string[] = [];
  if (includeHeader) {
    lines.push(columns.map((c) => escapeCsvCell(c, delimiter, false)).join(delimiter));
  }
  for (const row of normalizedRows) {
    lines.push(
      columns
        .map((c) => escapeCsvCell(row[c], delimiter, escapeFormulaInjection))
        .join(delimiter),
    );
  }

  return {
    csv: lines.join('\n'),
    rowCount: normalizedRows.length,
    columns,
  };
}

/**
 * Normalizes RFC 4180 CSV formatting and line endings for a given delimiter.
 */
export function normalizeCsv(csvText: string, delimiter = ','): string {
  if (!csvText || !csvText.trim()) return '';
  const rows = parseCsvRows(csvText, delimiter).filter((r) => !(r.length === 1 && r[0] === ''));
  if (rows.length === 0) return '';
  const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
  return rows
    .map((row) =>
      Array.from({ length: maxCols }, (_, i) => escapeCsvCell(row[i] ?? '', delimiter, false)).join(
        delimiter,
      ),
    )
    .join('\n');
}

/**
 * Heuristic format detector for auto-detecting if input is JSON or CSV.
 */
export function detectCsvOrJsonFormat(content: string): 'json' | 'csv' | 'unknown' {
  const trimmed = content.trim();
  if (!trimmed) return 'unknown';

  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Fall through to CSV check
    }
  }

  const rows = parseCsvRows(trimmed);
  return rows.length > 0 ? 'csv' : 'unknown';
}

export const CSV_PRESETS: CsvPreset[] = [
  {
    name: 'Users Directory',
    description: 'User records with nested profile metadata and RFC 4180 quoted commas',
    json: JSON.stringify(
      [
        {
          id: 1,
          name: 'Lovelace, Ada',
          email: 'ada@analytical.org',
          meta: { role: 'admin', active: true },
        },
        {
          id: 2,
          name: 'Hopper, Grace',
          email: 'grace@compiler.org',
          meta: { role: 'maintainer', active: true },
        },
        {
          id: 3,
          name: 'Turing, Alan',
          email: 'alan@bletchley.org',
          meta: { role: 'researcher', active: false },
        },
      ],
      null,
      2,
    ),
    csv: [
      'id,name,email,meta.role,meta.active',
      '1,"Lovelace, Ada",ada@analytical.org,admin,true',
      '2,"Hopper, Grace",grace@compiler.org,maintainer,true',
      '3,"Turing, Alan",alan@bletchley.org,researcher,false',
    ].join('\n'),
  },
  {
    name: 'Orders Summary',
    description: 'E-commerce order rows with numeric totals, currencies, and payment state',
    json: JSON.stringify(
      [
        {
          orderId: 'ORD-1041',
          customer: 'Acme Corp',
          total: 249.5,
          currency: 'USD',
          paid: true,
          createdAt: '2026-04-12T09:30:00Z',
        },
        {
          orderId: 'ORD-1042',
          customer: 'Northwind Traders',
          total: 89.0,
          currency: 'EUR',
          paid: false,
          createdAt: '2026-04-12T11:15:00Z',
        },
        {
          orderId: 'ORD-1043',
          customer: 'Contoso, Ltd.',
          total: 1200,
          currency: 'USD',
          paid: true,
          createdAt: '2026-04-13T14:05:00Z',
        },
      ],
      null,
      2,
    ),
    csv: [
      'orderId,customer,total,currency,paid,createdAt',
      'ORD-1041,Acme Corp,249.5,USD,true,2026-04-12T09:30:00Z',
      'ORD-1042,Northwind Traders,89,EUR,false,2026-04-12T11:15:00Z',
      'ORD-1043,"Contoso, Ltd.",1200,USD,true,2026-04-13T14:05:00Z',
    ].join('\n'),
  },
  {
    name: 'API Metrics',
    description: 'Service endpoint latency, HTTP status, and public visibility flags',
    json: JSON.stringify(
      [
        { method: 'GET', path: '/api/v1/users', status: 200, avgLatencyMs: 42, public: false },
        { method: 'POST', path: '/api/v1/orders', status: 201, avgLatencyMs: 118, public: false },
        { method: 'GET', path: '/health', status: 200, avgLatencyMs: 4, public: true },
      ],
      null,
      2,
    ),
    csv: [
      'method,path,status,avgLatencyMs,public',
      'GET,/api/v1/users,200,42,false',
      'POST,/api/v1/orders,201,118,false',
      'GET,/health,200,4,true',
    ].join('\n'),
  },
];


