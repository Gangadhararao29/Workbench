export interface ParsedCsharpProperty {
  name: string;
  type: string;
  nullable: boolean;
  jsonName?: string;
  defaultVal?: string;
}

export function findCsharpLiteralEnd(source: string, start: number): number | null {
  let cursor = start;
  let dollars = 0;
  let verbatim = false;

  if (source[cursor] === '@') {
    cursor++;
    if (source[cursor] === '$') {
      dollars++;
      cursor++;
    }
    verbatim = true;
  } else {
    while (source[cursor] === '$') {
      dollars++;
      cursor++;
    }
    if (source[cursor] === '@') {
      verbatim = true;
      cursor++;
    }
  }

  const quote = source[cursor];
  if ((quote !== '"' && quote !== "'") || (quote === "'" && cursor !== start)) return null;

  if (quote === '"' && !verbatim) {
    let quoteCount = 0;
    while (source[cursor + quoteCount] === '"') quoteCount++;
    if (quoteCount >= 3) {
      const closing = source.indexOf('"'.repeat(quoteCount), cursor + quoteCount);
      return closing < 0 ? source.length : closing + quoteCount;
    }
  }

  cursor++;
  let interpolationDepth = 0;
  while (cursor < source.length) {
    const ch = source[cursor];
    if (dollars > 0 && interpolationDepth > 0) {
      if (ch === '/' && source[cursor + 1] === '/') {
        while (cursor < source.length && source[cursor] !== '\n' && source[cursor] !== '\r') cursor++;
        continue;
      }
      if (ch === '/' && source[cursor + 1] === '*') {
        cursor += 2;
        while (cursor < source.length && !(source[cursor] === '*' && source[cursor + 1] === '/')) {
          cursor++;
        }
        cursor = Math.min(source.length, cursor + 2);
        continue;
      }
      const nestedLiteralEnd = findCsharpLiteralEnd(source, cursor);
      if (nestedLiteralEnd !== null) {
        cursor = nestedLiteralEnd;
        continue;
      }
    }

    if (dollars > 0 && interpolationDepth === 0 && ch === '{') {
      if (source[cursor + 1] === '{') {
        cursor += 2;
        continue;
      }
      interpolationDepth = 1;
      cursor++;
      continue;
    }
    if (dollars > 0 && interpolationDepth === 0 && ch === '}' && source[cursor + 1] === '}') {
      cursor += 2;
      continue;
    }
    if (interpolationDepth > 0 && ch === '{') {
      interpolationDepth++;
      cursor++;
      continue;
    }
    if (interpolationDepth > 0 && ch === '}') {
      interpolationDepth--;
      cursor++;
      continue;
    }

    if (verbatim && quote === '"' && ch === '"' && source[cursor + 1] === '"') {
      cursor += 2;
    } else if (!verbatim && ch === '\\') {
      cursor += 2;
    } else if (ch === quote && interpolationDepth === 0) {
      return cursor + 1;
    } else {
      cursor++;
    }
  }
  return source.length;
}

export function maskCsharpLiterals(source: string): string {
  const masked = source.split('');
  for (let index = 0; index < source.length; ) {
    const literalEnd = findCsharpLiteralEnd(source, index);
    if (literalEnd === null) {
      index++;
      continue;
    }
    for (let literalIndex = index; literalIndex < literalEnd; literalIndex++) {
      if (source[literalIndex] !== '\n' && source[literalIndex] !== '\r') {
        masked[literalIndex] = ' ';
      }
    }
    index = literalEnd;
  }
  return masked.join('');
}

export function decodeCsharpStringLiteral(literal: string): string {
  const quoteStart = literal.indexOf('"');
  if (quoteStart < 0) return literal;

  let quoteCount = 0;
  while (literal[quoteStart + quoteCount] === '"') quoteCount++;
  const content = literal.slice(quoteStart + quoteCount, -quoteCount);
  const prefix = literal.slice(0, quoteStart);
  if (prefix.includes('@')) return content.replace(/""/g, '"');

  return content.replace(
    /\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|x[0-9a-fA-F]{1,4}|.)/g,
    (_match, escaped: string) => {
      if (escaped[0] === 'u' || escaped[0] === 'U' || escaped[0] === 'x') {
        return String.fromCodePoint(Number.parseInt(escaped.slice(1), 16));
      }
      const simpleEscapes: Record<string, string> = {
        '0': '\0',
        a: '\x07',
        b: '\b',
        f: '\f',
        n: '\n',
        r: '\r',
        t: '\t',
        v: '\v',
      };
      return simpleEscapes[escaped] ?? escaped;
    },
  );
}

/**
 * Strips single-line and block comments from C# source while preserving string literals.
 */
export function stripCsharpComments(source: string): string {
  let result = '';
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    const literalEnd = findCsharpLiteralEnd(source, i);
    if (literalEnd !== null) {
      result += source.slice(i, literalEnd);
      i = literalEnd;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n' && source[i] !== '\r') {
        i++;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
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
 * Splits a parameter list by top-level commas, respecting nesting and string literals.
 */
export function splitCsharpParameters(paramStr: string): string[] {
  const result: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < paramStr.length; ) {
    const literalEnd = findCsharpLiteralEnd(paramStr, i);
    if (literalEnd !== null) {
      current += paramStr.slice(i, literalEnd);
      i = literalEnd;
      continue;
    }

    const ch = paramStr[i];
    if (ch === '<' || ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === '>' || ch === ')' || ch === ']' || ch === '}') depth--;

    if (ch === ',' && depth === 0) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
    i++;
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
  for (let index = openingBrace; index < source.length; ) {
    const literalEnd = findCsharpLiteralEnd(source, index);
    if (literalEnd !== null) {
      index = literalEnd;
      continue;
    }
    if (source[index] === '/' && source[index + 1] === '/') {
      while (index < source.length && source[index] !== '\n' && source[index] !== '\r') index++;
      continue;
    }
    if (source[index] === '/' && source[index + 1] === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) index++;
      index = Math.min(source.length, index + 2);
      continue;
    }
    if (source[index] === '{') {
      depth++;
    } else if (source[index] === '}' && --depth === 0) {
      return index;
    }
    index++;
  }
  return -1;
}

function extractJsonAttributeName(rawAttr: string | undefined): string | undefined {
  if (!rawAttr) return undefined;
  const jsonAttr = rawAttr.match(
    /JsonProperty(?:Name)?\s*\(\s*((?:@?\$*"(?:\\.|[^"\\])*")|(?:'[^']*'))\s*\)/,
  );
  if (!jsonAttr) return undefined;
  const literal = jsonAttr[1];
  return literal.startsWith("'") ? literal.slice(1, -1) : decodeCsharpStringLiteral(literal);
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
      name: namePart.replace(/^@/, ''),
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
    /(?:\[([^\]]+)\]\s*)*(?:(?:public|internal|private|protected|required|virtual|override|readonly|static|new)\s+)*([\w.@:<>,?\[\] ]+?)\s+(@?\w+)\s*(?:\{[^}]*\}|=>[^;]*;|=([^;]+);|;)/g;

  let match: RegExpExecArray | null;
  while ((match = propRegex.exec(body))) {
    const rawAttr = match[1];
    let rawType = match[2]?.trim();
    const propName = match[3]?.trim().replace(/^@/, '');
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
