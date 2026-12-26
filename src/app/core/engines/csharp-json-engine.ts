import { formatJson } from './json-engine';
import { capitalize } from './code-naming';
import {
  findMatchingBrace,
  maskCsharpLiterals,
  parseCsharpBodyProperties,
  parsePositionalRecordProperties,
  stripCsharpComments,
  type ParsedCsharpProperty,
} from './csharp-parser-utils';

export interface CsharpToJsonOptions {
  indent?: number | string;
  compact?: boolean;
  casing?: 'camel' | 'pascal' | 'snake' | 'preserve';
}

type CsharpProperty = ParsedCsharpProperty;

interface CsharpType {
  name: string;
  kind: 'class' | 'record' | 'struct' | 'enum';
  properties: CsharpProperty[];
  enumValues?: string[];
}

/**
 * Pure engine for parsing C# class or record definitions and converting them to sample JSON.
 */
export function convertCsharpToJson(source: string, options: CsharpToJsonOptions = {}): string {
  if (!source || !source.trim()) {
    throw new Error('No C# class or record found.');
  }

  const typesMap = parseCsharpTypes(source);
  if (typesMap.size === 0) {
    throw new Error('No C# class or record found.');
  }

  // Primary/root type is the first non-enum type parsed, or fallback to first type
  let rootType: CsharpType | undefined;
  for (const t of typesMap.values()) {
    if (t.kind !== 'enum') {
      rootType = t;
      break;
    }
  }
  if (!rootType) {
    rootType = typesMap.values().next().value;
  }

  if (!rootType) {
    throw new Error('No C# class or record found.');
  }

  const casing = options.casing ?? 'camel';
  const values: Record<string, unknown> = Object.create(null);

  for (const prop of rootType.properties) {
    const key = prop.jsonName || formatKey(prop.name, casing);
    values[key] = sampleValue(prop.type, prop.nullable, typesMap, casing);
  }

  return formatJson(values, {
    indent: options.indent ?? 2,
    compact: options.compact ?? false,
  });
}

function parseCsharpTypes(source: string): Map<string, CsharpType> {
  const clean = stripCsharpComments(source);
  const masked = maskCsharpLiterals(clean);
  const found: Array<CsharpType & { index: number }> = [];

  // 1. Positional records: public record Name(params);
  const positionalRecordRegex = /(?:public|internal|private)?\s*record\s+(?:struct\s+)?(\w+)\s*\(([^)]*)\)\s*;/g;
  let m: RegExpExecArray | null;
  while ((m = positionalRecordRegex.exec(masked))) {
    const parameterStart = m.index + m[0].indexOf('(') + 1;
    found.push({
      index: m.index,
      name: m[1],
      kind: 'record',
      properties: parsePositionalRecordProperties(clean.slice(parameterStart, parameterStart + m[2].length)),
    });
  }

  // 2. Enums: (public)? enum Name { Member1, Member2 }
  const enumRegex = /(?:public|internal|private)?\s*enum\s+(\w+)\s*\{([^}]*)\}/g;
  while ((m = enumRegex.exec(masked))) {
    const typeName = m[1];
    const bodyStart = m.index + m[0].indexOf('{') + 1;
    const enumBody = clean.slice(bodyStart, bodyStart + m[2].length);
    const enumValues = enumBody
      .split(',')
      .map(v => v.split('=')[0].trim())
      .filter(v => Boolean(v) && !v.startsWith('//'));

    found.push({
      index: m.index,
      name: typeName,
      kind: 'enum',
      properties: [],
      enumValues
    });
  }

  // 3. Body-based types: (class|record|struct) Name { ... }
  const bodyTypeRegex = /(?:public|internal|private)?\s*(?:class|record|struct)\s+(\w+)(?:<[^>]+>)?(?:\s*:\s*[^{]+)?\s*\{/g;
  while ((m = bodyTypeRegex.exec(masked))) {
    const typeName = m[1];
    const bodyStart = m.index + m[0].length - 1;
    const bodyEnd = findMatchingBrace(clean, bodyStart);
    if (bodyEnd < 0) continue;

    const body = clean.slice(bodyStart + 1, bodyEnd);
    const properties = parseCsharpBodyProperties(body);

    found.push({ index: m.index, name: typeName, kind: 'class', properties });
  }

  // Sort by appearance in source so root type is first declared type
  found.sort((a, b) => a.index - b.index);

  const types = new Map<string, CsharpType>();
  for (const item of found) {
    types.set(item.name, item);
  }
  return types;
}

function sampleValue(
  type: string,
  nullable: boolean,
  typesMap: Map<string, CsharpType>,
  casing: CsharpToJsonOptions['casing'] = 'camel',
  visited = new Set<string>()
): unknown {
  if (nullable) return null;

  // Dictionaries
  const dict = type.match(/^(?:Dictionary|IDictionary|IReadOnlyDictionary)<([^,]+),\s*(.+)>$/);
  if (dict) {
    const valType = dict[2].trim();
    return {
      key: sampleValue(valType, false, typesMap, casing, visited)
    };
  }

  // Collections & Arrays
  const collection = type.match(/^(?:List|IList|IReadOnlyList|ICollection|IReadOnlyCollection|IEnumerable|ISet|HashSet)<(.+)>$/);
  if (collection) {
    return [sampleValue(collection[1].trim(), false, typesMap, casing, visited)];
  }
  if (type.endsWith('[]')) {
    return [sampleValue(type.slice(0, -2).trim(), false, typesMap, casing, visited)];
  }

  // Primitives
  if (/^(bool|boolean)$/i.test(type)) return true;
  if (/^(int|long|short|byte|sbyte|uint|ulong|ushort|float|double|decimal)$/i.test(type)) return 0;
  if (/^(DateTime|DateTimeOffset)$/i.test(type)) return '2026-01-01T00:00:00Z';
  if (/^DateOnly$/i.test(type)) return '2026-01-01';
  if (/^(TimeOnly|TimeSpan)$/i.test(type)) return '00:00:00';
  if (/^Guid$/i.test(type)) return '00000000-0000-0000-0000-000000000000';
  if (/^Uri$/i.test(type)) return 'https://example.com';
  if (/^char$/i.test(type)) return 'a';
  if (/^(object|dynamic|JsonElement|JsonObject|JObject)$/i.test(type)) return {};
  if (/^(JsonArray|JArray)$/i.test(type)) return [];
  if (/^string$/i.test(type)) return 'string';

  // Custom types from typesMap
  if (typesMap && typesMap.has(type)) {
    const customType = typesMap.get(type)!;
    if (customType.kind === 'enum') {
      return customType.enumValues?.[0] ?? 'Value';
    }

    if (visited.has(type)) return null; // Avoid circular reference
    visited.add(type);
    const obj: Record<string, unknown> = Object.create(null);
    for (const p of customType.properties) {
      const propKey = p.jsonName || formatKey(p.name, casing);
      obj[propKey] = sampleValue(p.type, p.nullable, typesMap, casing, new Set(visited));
    }
    return obj;
  }

  return 'string';
}

function formatKey(name: string, casing: CsharpToJsonOptions['casing']): string {
  if (!name) return '';
  switch (casing) {
    case 'pascal':
      return capitalize(name);
    case 'preserve':
      return name;
    case 'snake':
      return name
        .replace(/([A-Z])/g, '_$1')
        .toLowerCase()
        .replace(/^_/, '');
    case 'camel':
    default:
      return name.charAt(0).toLowerCase() + name.slice(1);
  }
}
