export type GuidFormat = 'plain' | 'csv' | 'sql' | 'csharp' | 'json' | 'typescript' | 'base64';
export type GuidCasing = 'lower' | 'upper';
export type GuidVersion = 'v4' | 'v7' | 'nil' | 'max';
export type GuidWrapper = 'none' | 'braces' | 'parens' | 'urn';

export interface GuidGeneratorOptions {
  count?: number;
  version?: GuidVersion;
  casing?: GuidCasing;
  format?: GuidFormat;
  hyphens?: boolean;
  wrapper?: GuidWrapper;
}

export interface GuidFormatOptions {
  format?: GuidFormat;
  casing?: GuidCasing;
  hyphens?: boolean;
  wrapper?: GuidWrapper;
}

export interface GuidFormattedVariants {
  standard: string;
  uppercase: string;
  noHyphens: string;
  braces: string;
  parentheses: string;
  urn: string;
  base64: string;
  csharpGuid: string;
  hexBytes: string;
}

export interface GuidInspection {
  isValid: boolean;
  error: string | null;
  canonical: string;
  versionNumber: number | null;
  versionLabel: string;
  variantLabel: string;
  timestampMs: number | null;
  timestampIso: string | null;
  timestampLocal: string | null;
  formats: GuidFormattedVariants | null;
}

export interface GuidBatchParseResult {
  guids: string[];
  invalidTokens: string[];
}

export const NIL_UUID = '00000000-0000-0000-0000-000000000000';
export const MAX_UUID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

const UUID_HYPHENATED_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_COMPACT_RE = /^[0-9a-f]{32}$/i;
const UUID_EXTRACT_RE =
  /(?:urn:uuid:)?[{("']?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}[})"']?/gi;

export function generateUuidV7(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  const now = BigInt(Date.now());
  bytes[0] = Number((now >> 40n) & 0xffn);
  bytes[1] = Number((now >> 32n) & 0xffn);
  bytes[2] = Number((now >> 24n) & 0xffn);
  bytes[3] = Number((now >> 16n) & 0xffn);
  bytes[4] = Number((now >> 8n) & 0xffn);
  bytes[5] = Number(now & 0xffn);

  // Version 7 (0111xxxx)
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  // Variant RFC 4122 / 9562 (10xxxxxx)
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  return bytesToCanonicalUuid(bytes);
}

export function generateGuids(count: number, version: GuidVersion = 'v4'): string[] {
  const safeCount = Math.max(1, Math.min(1000, Math.trunc(Number(count) || 1)));
  return Array.from({ length: safeCount }, () => {
    switch (version) {
      case 'v7':
        return generateUuidV7();
      case 'nil':
        return NIL_UUID;
      case 'max':
        return MAX_UUID;
      case 'v4':
      default:
        return crypto.randomUUID();
    }
  });
}

export function applyGuidStyle(
  guid: string,
  options: { casing?: GuidCasing; hyphens?: boolean; wrapper?: GuidWrapper } = {},
): string {
  const casing = options.casing ?? 'lower';
  const hyphens = options.hyphens ?? true;
  const wrapper = options.wrapper ?? 'none';

  const parsed = parseGuid(guid);
  if (!parsed.isValid) {
    throw new Error(parsed.error);
  }
  const canonical = parsed.canonical;
  const body = hyphens ? canonical : canonical.replace(/-/g, '');
  const cased = casing === 'upper' ? body.toUpperCase() : body.toLowerCase();

  switch (wrapper) {
    case 'braces':
      return `{${cased}}`;
    case 'parens':
      return `(${cased})`;
    case 'urn':
      return `urn:uuid:${cased}`;
    case 'none':
    default:
      return cased;
  }
}

export function formatGuids(
  guids: string[],
  formatOrOptions: GuidFormat | GuidFormatOptions = 'plain',
  casing: GuidCasing = 'lower',
): string {
  const opts: GuidFormatOptions =
    typeof formatOrOptions === 'string'
      ? { format: formatOrOptions, casing, hyphens: true, wrapper: 'none' }
      : formatOrOptions;

  const format = opts.format ?? 'plain';
  const resolvedCasing = opts.casing ?? casing;
  const hyphens = opts.hyphens ?? true;
  const wrapper = opts.wrapper ?? 'none';
  const canonicalGuids = guids.map((value, index) => {
    if (typeof value !== 'string') {
      throw new Error(`GUID at position ${index + 1} must be a string.`);
    }
    const parsed = parseGuid(value);
    if (!parsed.isValid) {
      throw new Error(`Invalid GUID at position ${index + 1}: ${parsed.error}`);
    }
    return parsed.canonical;
  });

  if (format === 'base64') {
    return canonicalGuids.map(uuidToBase64).join('\n');
  }

  const styled = canonicalGuids.map((value) =>
    applyGuidStyle(value, { casing: resolvedCasing, hyphens, wrapper }),
  );
  const singleQuoted = styled.map((value) => `'${value}'`);

  switch (format) {
    case 'csv':
      return styled.join(', ');
    case 'sql':
      return `IN (\n  ${singleQuoted.join(',\n  ')}\n)`;
    case 'csharp':
      return `new[]\n{\n${styled.map((value) => `  Guid.Parse("${value}"),`).join('\n')}\n}`;
    case 'json':
      return JSON.stringify(styled, null, 2);
    case 'typescript':
      return `[\n${singleQuoted.map((value) => `  ${value},`).join('\n')}\n]`;
    case 'plain':
    default:
      return styled.join('\n');
  }
}

export function parseGuid(
  raw: string,
): { isValid: true; canonical: string } | { isValid: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { isValid: false, error: 'Enter a GUID or UUID to inspect or convert.' };
  }

  let candidate = trimmed;

  // Unwrap C# Guid.Parse("...") or new Guid("...")
  const csharpWrap = candidate.match(/^(?:Guid\.Parse|new\s+Guid)\(\s*["']([^"']+)["']\s*\)\s*;?$/i);
  if (csharpWrap) {
    candidate = csharpWrap[1].trim();
  }

  // Strip surrounding quotes
  if (
    (candidate.startsWith('"') && candidate.endsWith('"')) ||
    (candidate.startsWith("'") && candidate.endsWith("'"))
  ) {
    candidate = candidate.slice(1, -1).trim();
  }

  // Strip URN prefix
  if (candidate.toLowerCase().startsWith('urn:uuid:')) {
    candidate = candidate.slice(9).trim();
  }

  // Strip braces or parentheses
  if (
    (candidate.startsWith('{') && candidate.endsWith('}')) ||
    (candidate.startsWith('(') && candidate.endsWith(')'))
  ) {
    candidate = candidate.slice(1, -1).trim();
  }

  if (UUID_HYPHENATED_RE.test(candidate)) {
    return { isValid: true, canonical: candidate.toLowerCase() };
  }

  if (UUID_COMPACT_RE.test(candidate)) {
    const lower = candidate.toLowerCase();
    return {
      isValid: true,
      canonical: `${lower.slice(0, 8)}-${lower.slice(8, 12)}-${lower.slice(12, 16)}-${lower.slice(16, 20)}-${lower.slice(20)}`,
    };
  }

  // Try 16-byte Base64 (22 chars unpadded or 24 chars padded with ==)
  const base64Bytes = tryDecodeBase64Uuid(candidate);
  if (base64Bytes) {
    return { isValid: true, canonical: bytesToCanonicalUuid(base64Bytes) };
  }

  return {
    isValid: false,
    error:
      'Invalid GUID format. Expected 32 hex digits (with or without hyphens), {braces}, (parens), urn:uuid:, or 16-byte Base64.',
  };
}

export function inspectGuid(raw: string): GuidInspection {
  const parsed = parseGuid(raw);
  if (!parsed.isValid) {
    return {
      isValid: false,
      error: parsed.error,
      canonical: '',
      versionNumber: null,
      versionLabel: '',
      variantLabel: '',
      timestampMs: null,
      timestampIso: null,
      timestampLocal: null,
      formats: null,
    };
  }

  const canonical = parsed.canonical;
  const bytes = uuidToBytes(canonical);
  const versionNibble = (bytes[6] & 0xf0) >> 4;
  const variantBits = bytes[8];

  let variantLabel = 'RFC 4122 / RFC 9562';
  if ((variantBits & 0x80) === 0) {
    variantLabel = 'NCS backward compatibility';
  } else if ((variantBits & 0xc0) === 0x80) {
    variantLabel = 'RFC 4122 / RFC 9562';
  } else if ((variantBits & 0xe0) === 0xc0) {
    variantLabel = 'Microsoft COM / DCOM';
  } else {
    variantLabel = 'Reserved (Future)';
  }

  let versionLabel = `UUID v${versionNibble}`;
  let versionNumber: number | null = versionNibble;
  let timestampMs: number | null = null;

  if (canonical === NIL_UUID) {
    versionLabel = 'Nil UUID (All zeros)';
    variantLabel = 'Nil (Special)';
    versionNumber = 0;
  } else if (canonical === MAX_UUID) {
    versionLabel = 'Max UUID (All ones)';
    variantLabel = 'Max (Special)';
    versionNumber = 15;
  } else {
    switch (versionNibble) {
      case 1:
        versionLabel = 'UUID v1 (Gregorian Time-based)';
        timestampMs = extractUuidV1TimestampMs(bytes);
        break;
      case 2:
        versionLabel = 'UUID v2 (DCE Security)';
        break;
      case 3:
        versionLabel = 'UUID v3 (MD5 Name-based)';
        break;
      case 4:
        versionLabel = 'UUID v4 (Random)';
        break;
      case 5:
        versionLabel = 'UUID v5 (SHA-1 Name-based)';
        break;
      case 6:
        versionLabel = 'UUID v6 (Reordered Gregorian Time)';
        break;
      case 7:
        versionLabel = 'UUID v7 (Unix Epoch Time)';
        timestampMs = extractUuidV7TimestampMs(bytes);
        break;
      case 8:
        versionLabel = 'UUID v8 (Custom / Experimental)';
        break;
      default:
        versionLabel = `Non-standard (nibble ${versionNibble})`;
        break;
    }
  }

  let timestampIso: string | null = null;
  let timestampLocal: string | null = null;
  if (timestampMs !== null && Number.isFinite(timestampMs)) {
    const date = new Date(timestampMs);
    if (!Number.isNaN(date.getTime())) {
      timestampIso = date.toISOString();
      timestampLocal = date.toLocaleString();
    }
  }

  return {
    isValid: true,
    error: null,
    canonical,
    versionNumber,
    versionLabel,
    variantLabel,
    timestampMs,
    timestampIso,
    timestampLocal,
    formats: {
      standard: canonical,
      uppercase: canonical.toUpperCase(),
      noHyphens: canonical.replace(/-/g, ''),
      braces: `{${canonical}}`,
      parentheses: `(${canonical})`,
      urn: `urn:uuid:${canonical}`,
      base64: uuidToBase64(canonical),
      csharpGuid: `Guid.Parse("${canonical}")`,
      hexBytes: Array.from(bytes, (b) => `0x${b.toString(16).padStart(2, '0')}`).join(', '),
    },
  };
}

export function parseMultipleGuids(raw: string): GuidBatchParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return { guids: [], invalidTokens: [] };

  // First extract any embedded UUID/GUID literals cleanly (handles SQL IN, JSON, C#, CSV, etc.)
  const matches = trimmed.match(UUID_EXTRACT_RE);
  if (matches && matches.length > 0) {
    const remainder = trimmed
      .replace(UUID_EXTRACT_RE, ' ')
      .replace(/\b(?:IN|new|Guid|Parse|Guid\.Parse)\b/gi, ' ')
      .replace(/[\[\]{}()'",;\s]+/g, ' ')
      .trim();

    const guids: string[] = [];
    const invalidTokens: string[] = [];

    for (const match of matches) {
      const parsed = parseGuid(match);
      if (parsed.isValid) guids.push(parsed.canonical);
      else invalidTokens.push(match);
    }

    if (remainder) {
      for (const token of remainder.split(/\s+/)) {
        if (!token) continue;
        const parsed = parseGuid(token);
        if (parsed.isValid) guids.push(parsed.canonical);
        else invalidTokens.push(token);
      }
    }

    return { guids, invalidTokens };
  }

  // Fallback token-by-token (e.g., Base64 lines)
  const tokens = trimmed
    .split(/[\r\n,\s;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const guids: string[] = [];
  const invalidTokens: string[] = [];
  for (const token of tokens) {
    const parsed = parseGuid(token);
    if (parsed.isValid) guids.push(parsed.canonical);
    else invalidTokens.push(token);
  }

  return { guids, invalidTokens };
}

function uuidToBytes(canonical: string): Uint8Array {
  const hex = canonical.replace(/-/g, '');
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToCanonicalUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function uuidToBase64(canonical: string): string {
  const bytes = uuidToBytes(canonical);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function tryDecodeBase64Uuid(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]{22}(?:==)?$/.test(value)) return null;
  const normalized = value.length === 22 ? `${value}==` : value;
  try {
    const binary = atob(normalized);
    if (binary.length !== 16) return null;
    const bytes = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function extractUuidV7TimestampMs(bytes: Uint8Array): number {
  const ms =
    (BigInt(bytes[0]) << 40n) |
    (BigInt(bytes[1]) << 32n) |
    (BigInt(bytes[2]) << 24n) |
    (BigInt(bytes[3]) << 16n) |
    (BigInt(bytes[4]) << 8n) |
    BigInt(bytes[5]);
  return Number(ms);
}

function extractUuidV1TimestampMs(bytes: Uint8Array): number {
  const timeLow =
    (BigInt(bytes[0]) << 24n) | (BigInt(bytes[1]) << 16n) | (BigInt(bytes[2]) << 8n) | BigInt(bytes[3]);
  const timeMid = (BigInt(bytes[4]) << 8n) | BigInt(bytes[5]);
  const timeHi = ((BigInt(bytes[6]) & 0x0fn) << 8n) | BigInt(bytes[7]);
  const gregorian100Ns = (timeHi << 48n) | (timeMid << 32n) | timeLow;
  // Offset between UUID Gregorian epoch (1582-10-15) and Unix epoch (1970-01-01) in 100ns ticks
  const GREGORIAN_OFFSET_100NS = 122192928000000000n;
  return Number((gregorian100Ns - GREGORIAN_OFFSET_100NS) / 10000n);
}
