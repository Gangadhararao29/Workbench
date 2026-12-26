import { type Node, type Parser, type Tree } from 'web-tree-sitter';
import {
  decodeCsharpStringLiteral,
  findMatchingBrace,
  maskCsharpLiterals,
  parseCsharpBodyProperties,
  parsePositionalRecordProperties,
  stripCsharpComments,
} from './csharp-parser-utils';

export interface CSharpConversionOptions {
  outputType?: string;
  naming?: string;
  nullable?: string;
  enumOutput?: string;
}

export interface CSharpProperty {
  name: string;
  type: string;
  nullable: boolean;
  jsonName?: string;
}

export interface CSharpType {
  name: string;
  kind: 'class' | 'record' | 'enum';
  properties: CSharpProperty[];
  values: string[];
}

// ---------------------------------------------------------------------------
// Tree-sitter initialisation (lazy, single-instance)
// web-tree-sitter is an ESM browser package. Its Node.js code paths
// (fs/promises, module) are guarded by runtime checks and never execute in
// the browser — we mark them external via angular.json → externalDependencies
// so esbuild does not try to bundle them.
// ---------------------------------------------------------------------------

let parserReady: Promise<Parser> | null = null;

function getParser(): Promise<Parser> {
  if (parserReady) return parserReady;

  parserReady = (async () => {
    // Dynamic import keeps tree-sitter out of the initial bundle chunk.
    const TreeSitter = await import('web-tree-sitter');
    await TreeSitter.Parser.init({
      locateFile: () => '/assets/tree-sitter/web-tree-sitter.wasm',
    });
    const CSharp = await TreeSitter.Language.load('/assets/tree-sitter/tree-sitter-c_sharp.wasm');
    const parser = new TreeSitter.Parser();
    parser.setLanguage(CSharp);
    return parser;
  })();

  return parserReady;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function convertCsharpToTypescript(
  source: string,
  config: CSharpConversionOptions = {}
): Promise<string> {
  const types = await parseTypes(source);
  return types.length ? types.map(type => renderType(type, config)).join('\n\n') + '\n' : '';
}

// ---------------------------------------------------------------------------
// Parser — tree-sitter CST walk with fallback
// ---------------------------------------------------------------------------

export async function parseTypes(source: string): Promise<CSharpType[]> {
  let tree: Tree | null = null;
  try {
    const parser = await getParser();
    tree = parser.parse(source);
    if (tree) {
      const types: CSharpType[] = [];
      walkNode(tree.rootNode, types);
      if (types.length > 0) return types;
    }
  } catch {
    // If wasm is unavailable (e.g. unit tests or network error), fallback to pure parser
  } finally {
    tree?.delete();
  }

  return parseTypesFallback(source);
}

function walkNode(node: Node, types: CSharpType[]): void {
  for (const child of node.children) {
    if (
      child.type === 'class_declaration' ||
      child.type === 'record_declaration' ||
      child.type === 'record_struct_declaration'
    ) {
      const parsed = parseClassOrRecord(child);
      if (parsed) types.push(parsed);
    } else if (child.type === 'enum_declaration') {
      const parsed = parseEnum(child);
      if (parsed) types.push(parsed);
    } else {
      // Recurse into namespaces, file-scoped namespaces, etc.
      walkNode(child, types);
    }
  }
}

function parseClassOrRecord(node: Node): CSharpType | null {
  const nameNode = node.childForFieldName('name');
  if (!nameNode) return null;

  const kind = node.type.startsWith('record') ? 'record' : 'class';
  const properties: CSharpProperty[] = [];
  const body = node.childForFieldName('body');

  if (body) {
    for (const member of body.children) {
      if (member.type === 'property_declaration') {
        const prop = parseProperty(member);
        if (prop) properties.push(prop);
      } else if (member.type === 'field_declaration') {
        const prop = parseField(member);
        if (prop) properties.push(prop);
      }
    }
  }

  // Record primary constructor parameters are also properties
  const params = node.childForFieldName('parameters');
  if (params) {
    for (const param of params.children) {
      if (param.type === 'parameter') {
        const prop = parseParameter(param);
        if (prop) properties.push(prop);
      }
    }
  }

  return { name: nameNode.text, kind, properties, values: [] };
}

function parseProperty(node: Node): CSharpProperty | null {
  const typeNode = node.childForFieldName('type');
  const nameNode = node.childForFieldName('name');
  if (!typeNode || !nameNode) return null;

  const jsonName = findJsonPropertyName(node);
  const { typeName, nullable } = extractType(typeNode);

  return { name: nameNode.text, type: typeName, nullable, jsonName };
}

function parseField(node: Node): CSharpProperty | null {
  const typeNode = node.childForFieldName('type');
  const declarator = node.children.find((c: Node) => c.type === 'variable_declarator');
  if (!typeNode || !declarator) return null;

  const nameNode = declarator.childForFieldName('name');
  if (!nameNode) return null;

  const { typeName, nullable } = extractType(typeNode);
  return { name: nameNode.text, type: typeName, nullable };
}

function parseParameter(node: Node): CSharpProperty | null {
  const typeNode = node.childForFieldName('type');
  const nameNode = node.childForFieldName('name');
  if (!typeNode || !nameNode) return null;

  const { typeName, nullable } = extractType(typeNode);
  return { name: nameNode.text, type: typeName, nullable };
}

function parseEnum(node: Node): CSharpType | null {
  const nameNode = node.childForFieldName('name');
  if (!nameNode) return null;

  const body = node.childForFieldName('body');
  const values: string[] = [];

  if (body) {
    for (const member of body.children) {
      if (member.type === 'enum_member_declaration') {
        const memberName = member.childForFieldName('name');
        const memberValue = member.childForFieldName('value');
        if (memberName) {
          values.push(memberValue ? `${memberName.text} = ${memberValue.text}` : memberName.text);
        }
      }
    }
  }

  return { name: nameNode.text, kind: 'enum', properties: [], values };
}

function extractType(node: Node): { typeName: string; nullable: boolean } {
  if (node.type === 'nullable_type') {
    const inner = node.child(0);
    return { typeName: inner ? inner.text : node.text, nullable: true };
  }
  return { typeName: node.text, nullable: false };
}

function findJsonPropertyName(node: Node): string | undefined {
  for (const child of node.children) {
    if (child.type === 'attribute_list') {
      for (const attr of child.children) {
        if (attr.type === 'attribute') {
          const attrName = attr.childForFieldName('name');
          const text = attrName?.text;
          if (text === 'JsonPropertyName' || text === 'JsonProperty' || text === 'DataMember') {
            const args = attr.childForFieldName('argument_list');
            if (args) {
              const strNode = args.children.find(
                (c: Node) => c.type === 'string_literal' || c.type === 'verbatim_string_literal'
              );
              if (strNode) return decodeCsharpStringLiteral(strNode.text);
            }
          }
        }
      }
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Pure Fallback Parser (Robust, synchronous, zero wasm dependencies)
// ---------------------------------------------------------------------------

function parseTypesFallback(source: string): CSharpType[] {
  const clean = stripCsharpComments(source);
  const masked = maskCsharpLiterals(clean);
  const found: Array<CSharpType & { index: number }> = [];

  // Positional records
  const positionalRecordRegex = /(?:public|internal|private)?\s*record\s+(?:struct\s+)?(\w+)\s*\(([^)]*)\)\s*;/g;
  let m: RegExpExecArray | null;
  while ((m = positionalRecordRegex.exec(masked))) {
    const parameterStart = m.index + m[0].indexOf('(') + 1;
    found.push({
      index: m.index,
      name: m[1],
      kind: 'record',
      properties: parsePositionalRecordProperties(clean.slice(parameterStart, parameterStart + m[2].length)),
      values: [],
    });
  }

  // Enums
  const enumRegex = /(?:public|internal|private)?\s*enum\s+(\w+)\s*\{([^}]*)\}/g;
  while ((m = enumRegex.exec(masked))) {
    const typeName = m[1];
    const bodyStart = m.index + m[0].indexOf('{') + 1;
    const enumBody = clean.slice(bodyStart, bodyStart + m[2].length);
    const values = enumBody
      .split(',')
      .map(v => v.trim())
      .filter(Boolean);

    found.push({
      index: m.index,
      name: typeName,
      kind: 'enum',
      properties: [],
      values
    });
  }

  // Body-based types
  const bodyTypeRegex = /(?:public|internal|private)?\s*(?:class|record|struct)\s+(\w+)(?:<[^>]+>)?(?:\s*:\s*[^{]+)?\s*\{/g;
  while ((m = bodyTypeRegex.exec(masked))) {
    const typeName = m[1];
    const bodyStart = m.index + m[0].length - 1;
    const bodyEnd = findMatchingBrace(clean, bodyStart);
    if (bodyEnd < 0) continue;

    const body = clean.slice(bodyStart + 1, bodyEnd);
    const properties = parseCsharpBodyProperties(body);

    found.push({ index: m.index, name: typeName, kind: 'class', properties, values: [] });
  }

  found.sort((a, b) => a.index - b.index);
  return found;
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

function renderType(type: CSharpType, config: CSharpConversionOptions): string {
  const typeName = toTypescriptIdentifier(type.name);
  if (type.kind === 'enum') {
    const values = type.values.map(value => {
      const separator = value.indexOf('=');
      const rawName = (separator < 0 ? value : value.slice(0, separator)).trim();
      const literalName = rawName.replace(/^@/, '');
      const enumName = toTypescriptIdentifier(rawName);
      const rawValue = separator < 0 ? '' : value.slice(separator + 1).trim();
      const numericValue = rawValue.match(/^(-?(?:0[xX][0-9a-fA-F]+|0[bB][01]+|\d+))[uUlL]*$/)?.[1];
      return {
        enumMember: `${enumName}${numericValue ? ` = ${numericValue}` : ''}`,
        literalName,
      };
    });
    return config.enumOutput === 'union'
      ? `export type ${typeName} =\n${values.map(value => `  | ${JSON.stringify(value.literalName)}`).join('\n')};`
      : `export enum ${typeName} {\n${values.map(value => `  ${value.enumMember},`).join('\n')}\n}`;
  }

  const declaration = config.outputType === 'type' ? 'type' : 'interface';
  const properties = type.properties.map(property => {
    const name = property.jsonName ?? propertyName(property.name, config.naming);
    const renderedName = isTypescriptPropertyIdentifier(name) ? name : JSON.stringify(name);
    const optional = config.nullable === 'optional' && property.nullable ? '?' : '';
    const nullable = property.nullable && config.nullable !== 'optional' ? ' | null' : '';
    return `  ${renderedName}${optional}: ${mapType(property.type)}${nullable};`;
  });
  const opening = declaration === 'type' ? `export type ${typeName} = {` : `export interface ${typeName} {`;
  const closing = declaration === 'type' ? '};' : '}';
  return `${opening}\n${properties.join('\n')}\n${closing}`;
}

function propertyName(name: string, naming: string | undefined): string {
  const identifier = name.replace(/^@/, '');
  if (naming === 'preserve' || naming === 'pascal') return identifier;
  return identifier.charAt(0).toLowerCase() + identifier.slice(1);
}

const TYPESCRIPT_RESERVED_WORDS = new Set([
  'any',
  'as',
  'boolean',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'declare',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'from',
  'function',
  'get',
  'if',
  'implements',
  'import',
  'in',
  'infer',
  'instanceof',
  'interface',
  'is',
  'keyof',
  'let',
  'module',
  'namespace',
  'never',
  'new',
  'null',
  'number',
  'object',
  'of',
  'package',
  'private',
  'protected',
  'public',
  'readonly',
  'require',
  'return',
  'static',
  'string',
  'super',
  'switch',
  'symbol',
  'this',
  'throw',
  'true',
  'try',
  'type',
  'typeof',
  'undefined',
  'unique',
  'unknown',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

function toTypescriptIdentifier(value: string): string {
  const unescaped = value.replace(/^@/, '');
  const identifier = unescaped.replace(/[^A-Za-z0-9_$]/g, '_');
  const valid = /^[A-Za-z_$]/.test(identifier) ? identifier : `_${identifier}`;
  return TYPESCRIPT_RESERVED_WORDS.has(valid) ? `_${valid}` : valid;
}

function isTypescriptPropertyIdentifier(value: string): boolean {
  return (
    /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value) &&
    !TYPESCRIPT_RESERVED_WORDS.has(value)
  );
}

function mapType(type: string): string {
  const normalized = type.trim().replace(/^global::/, '');
  if (!normalized) return 'unknown';
  if (normalized.endsWith('?')) return `${mapType(normalized.slice(0, -1))} | null`;
  if (normalized.endsWith('[]')) {
    const elementType = mapType(normalized.slice(0, -2));
    return `${elementType.includes(' | ') ? `(${elementType})` : elementType}[]`;
  }

  const genericStart = normalized.indexOf('<');
  if (genericStart >= 0 && normalized.endsWith('>')) {
    const base = normalized.slice(0, genericStart).trim();
    const args = splitGenericArguments(normalized.slice(genericStart + 1, -1));
    if (!args) return 'unknown';
    const baseName = base.split(/[.:]/).pop()?.replace(/^@/, '') ?? '';
    const mappedArgs = args.map(mapType);
    if (
      ['List', 'IList', 'ICollection', 'IEnumerable', 'IReadOnlyCollection', 'IReadOnlyList', 'ISet', 'HashSet'].includes(baseName) &&
      mappedArgs.length === 1
    ) {
      const elementType = mappedArgs[0];
      return `${elementType.includes(' | ') ? `(${elementType})` : elementType}[]`;
    }
    if (
      ['Dictionary', 'IDictionary', 'IReadOnlyDictionary'].includes(baseName) &&
      mappedArgs.length === 2
    ) {
      return `Record<${mappedArgs[0]}, ${mappedArgs[1]}>`;
    }
    if (baseName === 'Nullable' && mappedArgs.length === 1) {
      return `${mappedArgs[0]} | null`;
    }
    return `${toTypescriptQualifiedName(base)}<${mappedArgs.join(', ')}>`;
  }

  const mappings: Record<string, string> = {
    string: 'string', char: 'string', bool: 'boolean', boolean: 'boolean',
    byte: 'number', sbyte: 'number', short: 'number', ushort: 'number',
    int: 'number', uint: 'number', long: 'number', ulong: 'number',
    Int16: 'number', Int32: 'number', Int64: 'number', UInt16: 'number', UInt32: 'number', UInt64: 'number',
    float: 'number', double: 'number', decimal: 'number',
    Guid: 'string', DateTime: 'Date', DateTimeOffset: 'Date', DateOnly: 'string',
    TimeSpan: 'string', TimeOnly: 'string', Uri: 'string',
    String: 'string', Char: 'string', Boolean: 'boolean', Byte: 'number', SByte: 'number',
    Single: 'number', Double: 'number', Decimal: 'number',
    Object: 'unknown', object: 'unknown', dynamic: 'unknown', JsonElement: 'unknown',
    JsonObject: 'Record<string, unknown>',
  };
  const finalName = normalized.split(/[.:]/).pop()?.replace(/^@/, '') ?? '';
  return mappings[normalized] ?? mappings[finalName] ?? toTypescriptQualifiedName(normalized);
}

function splitGenericArguments(source: string): string[] | null {
  const args: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < source.length; index++) {
    if (source[index] === '<') depth++;
    else if (source[index] === '>') {
      depth--;
      if (depth < 0) return null;
    } else if (source[index] === ',' && depth === 0) {
      args.push(source.slice(start, index).trim());
      start = index + 1;
    }
  }
  if (depth !== 0) return null;
  args.push(source.slice(start).trim());
  return args.every(Boolean) ? args : null;
}

function toTypescriptQualifiedName(value: string): string {
  const segments = value.replace(/^global::/, '').split(/\.|::/);
  if (
    segments.length === 0 ||
    segments.some((segment) => !/^@?[A-Za-z_$][A-Za-z0-9_$]*$/.test(segment))
  ) {
    return 'unknown';
  }
  return segments.map(toTypescriptIdentifier).join('.');
}
