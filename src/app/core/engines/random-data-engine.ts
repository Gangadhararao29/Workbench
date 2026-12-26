import { jsonToCsv } from './csv-engine';

export type RandomScalarKind =
  | 'uuid'
  | 'integer'
  | 'decimal'
  | 'boolean'
  | 'fullName'
  | 'email'
  | 'isoDate'
  | 'statusEnum'
  | 'phone'
  | 'slug';

export type RandomFieldKind = RandomScalarKind | 'array';

export interface RandomFieldSpec {
  name: string;
  kind: RandomFieldKind;
  min?: number;
  max?: number;
  enumValues?: string;
  arrayItemKind?: RandomScalarKind;
  arrayLength?: number;
}

export type RandomOutputFormat = 'json' | 'csv' | 'sql';

const SCALAR_KINDS = new Set<RandomScalarKind>([
  'uuid',
  'integer',
  'decimal',
  'boolean',
  'fullName',
  'email',
  'isoDate',
  'statusEnum',
  'phone',
  'slug',
]);

const FIRST_NAMES = ['Ada', 'Grace', 'Alan', 'Margaret', 'Linus', 'Barbara', 'Tim', 'Katherine', 'Edsger', 'Frances'];
const LAST_NAMES = ['Lovelace', 'Hopper', 'Turing', 'Hamilton', 'Torvalds', 'Liskov', 'Berners-Lee', 'Johnson', 'Dijkstra', 'Allen'];

function secureRandInt(maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] % maxExclusive;
}

export function generateRandomString(
  length = 24,
  options: { upper?: boolean; lower?: boolean; digits?: boolean; symbols?: boolean } = {},
): string {
  let charset = '';
  if (options.upper ?? true) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (options.lower ?? true) charset += 'abcdefghijklmnopqrstuvwxyz';
  if (options.digits ?? true) charset += '0123456789';
  if (options.symbols ?? false) charset += '!@#$%^&*()-_=+[]{}';
  if (!charset) charset = 'abcdefghijklmnopqrstuvwxyz0123456789';

  const arr = new Uint32Array(Math.max(1, Math.min(length, 512)));
  crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += charset[arr[i] % charset.length];
  }
  return out;
}

function generateScalarValue(
  kind: RandomScalarKind,
  field: RandomFieldSpec,
  rowIndex: number,
): unknown {
  const min = field.min ?? 1;
  const max = field.max ?? 1000;
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);

  switch (kind) {
    case 'uuid':
      return crypto.randomUUID();
    case 'integer':
      return lo + secureRandInt(hi - lo + 1);
    case 'decimal': {
      const val = lo + Math.random() * (hi - lo);
      return Number(val.toFixed(2));
    }
    case 'boolean':
      return secureRandInt(2) === 1;
    case 'fullName':
      return `${FIRST_NAMES[secureRandInt(FIRST_NAMES.length)]} ${LAST_NAMES[secureRandInt(LAST_NAMES.length)]}`;
    case 'email': {
      const f = FIRST_NAMES[secureRandInt(FIRST_NAMES.length)].toLowerCase();
      const l = LAST_NAMES[secureRandInt(LAST_NAMES.length)].toLowerCase().replace(/[^a-z]/g, '');
      return `${f}.${l}${rowIndex + 1}@example.com`;
    }
    case 'isoDate': {
      const daysBack = secureRandInt(365);
      return new Date(Date.now() - daysBack * 86_400_000).toISOString();
    }
    case 'statusEnum': {
      const opts = (field.enumValues || 'active,pending,archived')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return opts.length ? opts[secureRandInt(opts.length)] : 'active';
    }
    case 'phone':
      return `+1-555-${String(100 + secureRandInt(900))}-${String(1000 + secureRandInt(9000))}`;
    case 'slug':
      return `${FIRST_NAMES[secureRandInt(FIRST_NAMES.length)].toLowerCase()}-${generateRandomString(6, { upper: false, symbols: false })}`;
  }
}

function generateFieldValue(field: RandomFieldSpec, rowIndex: number): unknown {
  if (field.kind === 'array') {
    const rawLen = Number.isFinite(field.arrayLength) ? Number(field.arrayLength) : 3;
    const length = Math.max(0, Math.min(Math.floor(rawLen), 20));
    const itemKind: RandomScalarKind = field.arrayItemKind ?? 'slug';
    return Array.from({ length }, (_, idx) =>
      generateScalarValue(itemKind, field, rowIndex * 100 + idx),
    );
  }
  return generateScalarValue(field.kind, field, rowIndex);
}

export function generateSampleDataset(
  fields: RandomFieldSpec[],
  rowCount = 10,
  format: RandomOutputFormat = 'json',
  tableName = 'SampleRecords',
): string {
  if (!Array.isArray(fields)) throw new Error('Field definitions must be an array.');
  if (format !== 'json' && format !== 'csv' && format !== 'sql') {
    throw new Error('Choose a supported output format.');
  }
  if (typeof tableName !== 'string') throw new Error('Table name must be text.');
  fields.forEach((field, index) => validateField(field, index));
  const requestedCount = Number(rowCount);
  const count = Number.isFinite(requestedCount)
    ? Math.max(1, Math.min(Math.trunc(requestedCount), 500))
    : 10;
  const cleanFields = fields.filter((f) => f.name.trim());
  if (cleanFields.length === 0) return format === 'json' ? '[]' : '';

  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < count; i++) {
    const row: Record<string, unknown> = Object.create(null);
    for (const f of cleanFields) {
      row[f.name.trim()] = generateFieldValue(f, i);
    }
    rows.push(row);
  }

  const json = JSON.stringify(rows, null, 2);
  if (format === 'json') return json;
  if (format === 'csv') return jsonToCsv(json).csv;

  const cols = cleanFields.map((f) => f.name.trim());
  const sqlTableName = formatSqlIdentifier(tableName || 'SampleRecords', true);
  const sqlColumns = cols.map((column) => formatSqlIdentifier(column)).join(', ');
  const inserts = rows.map((row) => {
    const vals = cols.map((c) => {
      const v = row[c];
      if (v === null || v === undefined) return 'NULL';
      if (typeof v === 'number') return String(v);
      if (typeof v === 'boolean') return v ? '1' : '0';
      const serialized = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return `'${serialized.replace(/'/g, "''")}'`;
    });
    return `INSERT INTO ${sqlTableName} (${sqlColumns}) VALUES (${vals.join(', ')});`;
  });
  return inserts.join('\n');
}

function validateField(field: RandomFieldSpec, index: number): void {
  if (!field || typeof field !== 'object' || typeof field.name !== 'string') {
    throw new Error(`Field ${index + 1} must have a text name.`);
  }
  if (field.kind !== 'array' && !SCALAR_KINDS.has(field.kind)) {
    throw new Error(`Field "${field.name}" has an unsupported type.`);
  }
  if (
    field.kind === 'array' &&
    field.arrayItemKind !== undefined &&
    !SCALAR_KINDS.has(field.arrayItemKind)
  ) {
    throw new Error(`Array field "${field.name}" has an unsupported item type.`);
  }
  for (const key of ['min', 'max'] as const) {
    const value = field[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error(`Field "${field.name}" requires finite numeric bounds.`);
    }
  }
  if (
    field.arrayLength !== undefined &&
    (typeof field.arrayLength !== 'number' || !Number.isFinite(field.arrayLength))
  ) {
    throw new Error(`Array field "${field.name}" requires a finite item count.`);
  }
}

function formatSqlIdentifier(identifier: string, qualified = false): string {
  const segments = qualified ? identifier.split('.') : [identifier];
  if (segments.some((segment) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(segment))) {
    throw new Error(
      'SQL table and column names must start with a letter or underscore and contain only letters, digits, and underscores.',
    );
  }
  return segments.join('.');
}

