import { camelCase, pascalCase, pluralize } from './code-naming';
import {
  findMatchingBrace,
  parseCsharpBodyProperties,
  stripCsharpComments,
  type ParsedCsharpProperty,
} from './csharp-parser-utils';
import { runQuicktype } from './quicktype-helper';

export type JsonToCsharpOutputMode = 'schema' | 'data' | 'both';

export interface JsonToCsharpOptions {
  rootName?: string;
  namespace?: string;
  arrayType?: 'list' | 'array';
  outputMode?: JsonToCsharpOutputMode;
  variableName?: string;
  useVar?: boolean;
}

interface ParsedCsharpClass {
  name: string;
  properties: Map<string, ParsedCsharpProperty>;
}

const CSHARP_KEYWORDS = new Set([
  'abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char', 'checked',
  'class', 'const', 'continue', 'decimal', 'default', 'delegate', 'do', 'double', 'else',
  'enum', 'event', 'explicit', 'extern', 'false', 'finally', 'fixed', 'float', 'for',
  'foreach', 'goto', 'if', 'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock',
  'long', 'namespace', 'new', 'null', 'object', 'operator', 'out', 'override', 'params',
  'private', 'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed', 'short',
  'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch', 'this', 'throw', 'true',
  'try', 'typeof', 'uint', 'ulong', 'unchecked', 'unsafe', 'ushort', 'using', 'virtual',
  'void', 'volatile', 'while',
]);

export async function convertJsonToCsharp(
  nameOrOptions: string | JsonToCsharpOptions,
  value: Record<string, unknown> | unknown[] | string,
): Promise<string> {
  const opts: JsonToCsharpOptions =
    typeof nameOrOptions === 'string' ? { rootName: nameOrOptions } : nameOrOptions;

  const rootName = sanitizeClassName(opts.rootName || 'Root');
  const namespace = opts.namespace?.trim() || 'Workbench.Models';
  const arrayType = opts.arrayType === 'array' ? 'array' : 'list';
  const outputMode: JsonToCsharpOutputMode = opts.outputMode ?? 'schema';
  const useVar = opts.useVar ?? true;

  const schemaCode = await runQuicktype('csharp', rootName, value as Record<string, unknown> | string, {
    'just-types': 'true',
    'csharp-version': '6',
    namespace,
    'array-type': arrayType,
  });

  if (outputMode === 'schema') {
    return schemaCode;
  }

  const parsedValue: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  const classMap = parseQuicktypeClasses(schemaCode);
  const dataCode = generateCsharpDataInitializer(parsedValue, {
    rootName,
    arrayType,
    variableName: opts.variableName,
    useVar,
    classMap,
  });

  if (outputMode === 'data') {
    return dataCode;
  }

  return `// Data\n${dataCode}\n\n// Models\n${schemaCode}`;
}

function sanitizeClassName(raw: string): string {
  const name = pascalCase(raw, 'Root');
  return /^\d/.test(name) ? `_${name}` : name;
}

function sanitizeVariableName(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  const base = trimmed ? camelCase(trimmed, fallback) : fallback;
  const safe = /^\d/.test(base) ? `_${base}` : base;
  return CSHARP_KEYWORDS.has(safe) ? `@${safe}` : safe;
}

function parseQuicktypeClasses(schemaCode: string): Map<string, ParsedCsharpClass> {
  const clean = stripCsharpComments(schemaCode);
  const classes = new Map<string, ParsedCsharpClass>();
  const classRegex = /(?:public|internal|private)?\s*(?:partial\s+)?(?:class|record|struct)\s+(\w+)\s*\{/g;

  let match: RegExpExecArray | null;
  while ((match = classRegex.exec(clean))) {
    const className = match[1];
    const bodyStart = match.index + match[0].length - 1;
    const bodyEnd = findMatchingBrace(clean, bodyStart);
    if (bodyEnd < 0) continue;

    const body = clean.slice(bodyStart + 1, bodyEnd);
    const props = parseCsharpBodyProperties(body);
    const propMap = new Map<string, ParsedCsharpProperty>();
    for (const p of props) {
      propMap.set(p.name.toLowerCase(), p);
    }
    classes.set(className, { name: className, properties: propMap });
  }

  return classes;
}

interface DataGenContext {
  rootName: string;
  arrayType: 'list' | 'array';
  variableName?: string;
  useVar: boolean;
  classMap: Map<string, ParsedCsharpClass>;
}

function generateCsharpDataInitializer(value: unknown, ctx: DataGenContext): string {
  if (Array.isArray(value)) {
    const rootType = ctx.classMap.has(ctx.rootName)
      ? ctx.rootName
      : inferArrayElementType(value, ctx.rootName);
    const declaredType = ctx.arrayType === 'array' ? `${rootType}[]` : `List<${rootType}>`;
    const defaultVar = pluralize(camelCase(ctx.rootName, 'items'));
    const varName = sanitizeVariableName(ctx.variableName, defaultVar);
    const lhs = ctx.useVar ? `var ${varName}` : `${declaredType} ${varName}`;
    const expr = formatArrayExpr(value, declaredType, rootType, 0, ctx);
    return `${lhs} = ${expr};`;
  }

  if (isPlainObject(value)) {
    const className = ctx.classMap.has(ctx.rootName) ? ctx.rootName : sanitizeClassName(ctx.rootName);
    const defaultVar = camelCase(className, 'item');
    const varName = sanitizeVariableName(ctx.variableName, defaultVar);
    const lhs = ctx.useVar ? `var ${varName}` : `${className} ${varName}`;
    const expr = formatObjectExpr(value, className, 0, ctx);
    return `${lhs} = ${expr};`;
  }

  const primitiveType = inferPrimitiveCsharpType(value);
  const varName = sanitizeVariableName(ctx.variableName, camelCase(ctx.rootName, 'value'));
  const lhs = ctx.useVar ? `var ${varName}` : `${primitiveType} ${varName}`;
  return `${lhs} = ${formatValueExpr(value, primitiveType, '', 0, ctx)};`;
}

function formatObjectExpr(
  obj: Record<string, unknown>,
  typeName: string,
  depth: number,
  ctx: DataGenContext,
): string {
  const dictMatch = typeName.match(/^(?:Dictionary|IDictionary|IReadOnlyDictionary)<([^,]+),\s*(.+)>$/);
  if (dictMatch) {
    return formatDictionaryExpr(obj, dictMatch[1].trim(), dictMatch[2].trim(), depth, ctx);
  }

  const entries = Object.entries(obj);
  const resolvedType = typeName === 'object' ? 'Dictionary<string, object>' : typeName;
  if (resolvedType.startsWith('Dictionary<')) {
    return formatDictionaryExpr(obj, 'string', 'object', depth, ctx);
  }

  const indent = '    '.repeat(depth);
  const innerIndent = '    '.repeat(depth + 1);

  if (entries.length === 0) {
    return `new ${resolvedType}()`;
  }

  const parsedClass = ctx.classMap.get(resolvedType);
  const lines = entries.map(([key, val]) => {
    const propInfo = findProperty(parsedClass, key);
    const propName = propInfo?.name ?? toCsharpPropertyName(key);
    const propType = propInfo?.type ?? inferTypeForValue(val, propName, ctx.arrayType);
    const valExpr = formatValueExpr(val, propType, propName, depth + 1, ctx);
    return `${innerIndent}${propName} = ${valExpr}`;
  });

  return `new ${resolvedType}\n${indent}{\n${lines.join(',\n')}\n${indent}}`;
}

function formatDictionaryExpr(
  obj: Record<string, unknown>,
  keyType: string,
  valueType: string,
  depth: number,
  ctx: DataGenContext,
): string {
  const entries = Object.entries(obj);
  const indent = '    '.repeat(depth);
  const innerIndent = '    '.repeat(depth + 1);

  if (entries.length === 0) {
    return `new Dictionary<${keyType}, ${valueType}>()`;
  }

  const lines = entries.map(([key, val]) => {
    const valExpr = formatValueExpr(val, valueType, pascalCase(key, 'Value'), depth + 1, ctx);
    return `${innerIndent}[${formatCsharpString(key)}] = ${valExpr}`;
  });

  return `new Dictionary<${keyType}, ${valueType}>\n${indent}{\n${lines.join(',\n')}\n${indent}}`;
}

function formatArrayExpr(
  items: unknown[],
  collectionType: string,
  elementType: string,
  depth: number,
  ctx: DataGenContext,
): string {
  const isArray = collectionType.endsWith('[]') || ctx.arrayType === 'array';
  const normalizedType = isArray ? `${elementType}[]` : `List<${elementType}>`;

  if (items.length === 0) {
    return isArray ? `Array.Empty<${elementType}>()` : `new List<${elementType}>()`;
  }

  const indent = '    '.repeat(depth);
  const innerIndent = '    '.repeat(depth + 1);
  const allPrimitives = items.every(
    (item) => item === null || (typeof item !== 'object'),
  );

  if (allPrimitives && items.length <= 5) {
    const inline = items.map((item) => formatValueExpr(item, elementType, elementType, depth + 1, ctx));
    return `new ${normalizedType} { ${inline.join(', ')} }`;
  }

  const lines = items.map(
    (item) => `${innerIndent}${formatValueExpr(item, elementType, elementType, depth + 1, ctx)}`,
  );

  return `new ${normalizedType}\n${indent}{\n${lines.join(',\n')}\n${indent}}`;
}

function formatValueExpr(
  val: unknown,
  expectedType: string,
  propHint: string,
  depth: number,
  ctx: DataGenContext,
): string {
  if (val === null || val === undefined) {
    return 'null';
  }

  if (Array.isArray(val)) {
    const elemType = extractElementType(expectedType, val, propHint, ctx.classMap);
    const colType = expectedType.endsWith('[]') || expectedType.startsWith('List<')
      ? expectedType
      : (ctx.arrayType === 'array' ? `${elemType}[]` : `List<${elemType}>`);
    return formatArrayExpr(val, colType, elemType, depth, ctx);
  }

  if (isPlainObject(val)) {
    const targetType =
      expectedType && expectedType !== 'object' && expectedType !== 'dynamic'
        ? expectedType
        : resolveObjectTypeName(propHint, ctx.classMap);
    return formatObjectExpr(val, targetType, depth, ctx);
  }

  if (typeof val === 'string') {
    if (/^DateTimeOffset$/i.test(expectedType)) {
      return `DateTimeOffset.Parse(${formatCsharpString(val)})`;
    }
    if (/^DateTime$/i.test(expectedType)) {
      return `DateTime.Parse(${formatCsharpString(val)})`;
    }
    if (/^Guid$/i.test(expectedType)) {
      return `Guid.Parse(${formatCsharpString(val)})`;
    }
    if (/^Uri$/i.test(expectedType)) {
      return `new Uri(${formatCsharpString(val)})`;
    }
    return formatCsharpString(val);
  }

  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '0';
    if (/^decimal$/i.test(expectedType)) {
      return `${val}m`;
    }
    if (/^float$/i.test(expectedType)) {
      return `${val}f`;
    }
    return String(val);
  }

  if (typeof val === 'boolean') {
    return val ? 'true' : 'false';
  }

  return 'null';
}

function findProperty(
  parsedClass: ParsedCsharpClass | undefined,
  jsonKey: string,
): ParsedCsharpProperty | undefined {
  if (!parsedClass) return undefined;
  const direct = parsedClass.properties.get(toCsharpPropertyName(jsonKey).toLowerCase());
  if (direct) return direct;
  const stripped = parsedClass.properties.get(jsonKey.replace(/[^a-zA-Z0-9]/g, '').toLowerCase());
  return stripped;
}

function toCsharpPropertyName(key: string): string {
  const name = pascalCase(key, 'Property');
  return /^\d/.test(name) ? `_${name}` : name;
}

function extractElementType(
  collectionType: string,
  items: unknown[],
  propHint: string,
  classMap: Map<string, ParsedCsharpClass>,
): string {
  const listMatch = collectionType.match(/^(?:List|IList|IReadOnlyList|ICollection|IEnumerable)<(.+)>$/);
  if (listMatch) return listMatch[1].trim();
  if (collectionType.endsWith('[]')) return collectionType.slice(0, -2).trim();
  return inferArrayElementType(items, singularize(propHint), classMap);
}

function inferArrayElementType(
  items: unknown[],
  fallbackName: string,
  classMap?: Map<string, ParsedCsharpClass>,
): string {
  const firstNonNull = items.find((item) => item !== null && item !== undefined);
  if (firstNonNull === undefined) return 'object';
  if (isPlainObject(firstNonNull)) {
    const candidate = sanitizeClassName(fallbackName);
    if (classMap && !classMap.has(candidate)) {
      const singular = sanitizeClassName(singularize(fallbackName));
      if (classMap.has(singular)) return singular;
    }
    return candidate;
  }
  return inferPrimitiveCsharpType(firstNonNull);
}

function resolveObjectTypeName(propHint: string, classMap: Map<string, ParsedCsharpClass>): string {
  const candidate = sanitizeClassName(propHint || 'Item');
  if (classMap.has(candidate)) return candidate;
  return candidate;
}

function inferTypeForValue(val: unknown, propName: string, arrayType: 'list' | 'array'): string {
  if (Array.isArray(val)) {
    const elem = inferArrayElementType(val, singularize(propName));
    return arrayType === 'array' ? `${elem}[]` : `List<${elem}>`;
  }
  if (isPlainObject(val)) {
    return sanitizeClassName(propName);
  }
  return inferPrimitiveCsharpType(val);
}

function inferPrimitiveCsharpType(val: unknown): string {
  if (typeof val === 'boolean') return 'bool';
  if (typeof val === 'number') return Number.isInteger(val) ? 'long' : 'double';
  if (typeof val === 'string') return 'string';
  return 'object';
}

function singularize(name: string): string {
  if (!name) return 'Item';
  if (name.endsWith('ies') && name.length > 3) return `${name.slice(0, -3)}y`;
  if (name.endsWith('ses') || name.endsWith('xes') || name.endsWith('ches') || name.endsWith('shes')) {
    return name.slice(0, -2);
  }
  if (name.endsWith('s') && !name.endsWith('ss') && name.length > 1) return name.slice(0, -1);
  return name;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function formatCsharpString(str: string): string {
  const escaped = str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/\0/g, '\\0');
  return `"${escaped}"`;
}
