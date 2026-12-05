export interface ParsedCsharpProperty {
  name: string;
  type: string;
  nullable: boolean;
  jsonName?: string;
  defaultVal?: string;
}

/**
 * Strips single-line and block comments from C# source while preserving string literals.
 */
export function stripCsharpComments(source: string): string {
  let result = '';
  let i = 0;
  const len = source.length;
  let inString = false;
  let quoteChar = '';
  let isVerbatim = false;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (inString) {
      result += ch;
      if (isVerbatim) {
        if (ch === '"') {
          if (next === '"') {
            result += next;
            i += 2;
            continue;
          }
          inString = false;
        }
      } else if (ch === '\\') {
        result += next || '';
        i += 2;
        continue;
      } else if (ch === quoteChar) {
        inString = false;
      }
      i++;
      continue;
    }

    if ((ch === '@' || ch === '$') && next === '"') {
      inString = true;
      quoteChar = '"';
      isVerbatim = ch === '@' || source.slice(i, i + 3).includes('@');
      result += source.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quoteChar = ch;
      isVerbatim = false;
      result += ch;
      i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < len && source[i] !== '\n' && source[i] !== '\r') {
        i++;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        i++;
      }
      i += 2;
      continue;
    }

    result += ch;
    i++;
  }
  return result;
}

/**
 * Splits a parameter list by top-level commas, respecting generic/bracket/paren nesting.
 */
export function splitCsharpParameters(paramStr: string): string[] {
  const result: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < paramStr.length; i++) {
    const ch = paramStr[i];
    if (ch === '<' || ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === '>' || ch === ')' || ch === ']' || ch === '}') depth--;

    if (ch === ',' && depth === 0) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.trim()) {
    result.push(current.trim());
  }
  return result;
}

/**
 * Finds the index of the closing brace matching the opening brace at `openingBrace`.
 */
export function findMatchingBrace(source: string, openingBrace: number): number {
  let depth = 0;
  for (let index = openingBrace; index < source.length; index++) {
    if (source[index] === '{') depth++;
    if (source[index] === '}' && --depth === 0) return index;
  }
  return -1;
}

function extractJsonAttributeName(rawAttr: string | undefined): string | undefined {
  if (!rawAttr) return undefined;
  const jsonAttr = rawAttr.match(/JsonProperty(?:Name)?\s*\(\s*["']([^"']+)["']\s*\)/);
  return jsonAttr?.[1];
}

/**
 * Parses C# positional record parameters into property descriptors.
 */
export function parsePositionalRecordProperties(paramStr: string): ParsedCsharpProperty[] {
  const properties: ParsedCsharpProperty[] = [];
  for (const param of splitCsharpParameters(paramStr)) {
    const trimmed = param.trim();
    if (!trimmed) continue;
    const attrMatch = trimmed.match(/\[([^\]]+)\]/);
    const cleanParam = trimmed.replace(/\[[^\]]+\]/g, '').trim();

    const withoutDefault = cleanParam.split(/\s*=\s*/)[0].trim();
    const nameMatch = withoutDefault.match(/\b([a-zA-Z_@][a-zA-Z0-9_]*)$/);
    if (!nameMatch) continue;

    const namePart = nameMatch[1];
    let typePart = withoutDefault.slice(0, nameMatch.index).trim();
    const isNullable = typePart.endsWith('?');
    if (isNullable) typePart = typePart.slice(0, -1).trim();

    properties.push({
      name: namePart,
      type: typePart,
      nullable: isNullable,
      jsonName: extractJsonAttributeName(attrMatch?.[1]),
    });
  }
  return properties;
}

/**
 * Parses C# class/record/struct body properties using a regex fallback parser.
 */
export function parseCsharpBodyProperties(body: string): ParsedCsharpProperty[] {
  const properties: ParsedCsharpProperty[] = [];
  const propRegex =
    /(?:\[([^\]]+)\]\s*)*(?:(?:public|internal|private|protected|required|virtual|override|readonly|static|new)\s+)*([\w<>?,\[\] ]+?)\s+(\w+)\s*(?:\{[^}]*\}|=>[^;]*;|=([^;]+);|;)/g;

  let match: RegExpExecArray | null;
  while ((match = propRegex.exec(body))) {
    const rawAttr = match[1];
    let rawType = match[2]?.trim();
    const propName = match[3]?.trim();
    const defaultVal = match[4]?.trim();

    if (!rawType || !propName) continue;
    if (['void', 'return', 'class', 'struct', 'record', 'enum', 'get', 'set'].includes(rawType)) {
      continue;
    }

    rawType = rawType
      .replace(/\b(public|internal|private|protected|required|virtual|override|readonly|static|new)\b\s*/g, '')
      .trim();

    const isNullable = rawType.endsWith('?');
    if (isNullable) rawType = rawType.slice(0, -1).trim();

    properties.push({
      name: propName,
      type: rawType,
      nullable: isNullable,
      jsonName: extractJsonAttributeName(rawAttr),
      defaultVal,
    });
  }

  return properties;
}
