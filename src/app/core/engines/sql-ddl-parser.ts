export type SqlParserDialect = 'tsql' | 'postgres' | 'mysql' | 'sqlite' | 'auto';

export interface SqlToken {
  type: 'word' | 'quoted_ident' | 'string' | 'number' | 'symbol';
  value: string;
  raw: string;
  line: number;
  column: number;
}

export interface ParserDiagnostic {
  severity: 'warning' | 'error';
  message: string;
  line: number;
  column: number;
  statement?: string;
  blocking?: boolean;
}

export interface ParsedColumn {
  name: string;
  dataType: string;
  baseType: string;
  fullType: string;
  length?: number | 'max';
  precision?: number;
  scale?: number;
  nullable: boolean;
  isPrimaryKey: boolean;
  isIdentity: boolean;
  isUnique: boolean;
  defaultValue?: string;
  checkExpression?: string;
  checkConstraintName?: string;
  uniqueConstraintName?: string;
  computedExpression?: string;
  generatedStorage?: 'STORED' | 'VIRTUAL' | 'PERSISTED';
  references?: {
    schema?: string;
    table: string;
    columns: string[];
    onDelete?: string;
    onUpdate?: string;
  };
}

export interface ParsedPrimaryKey {
  name?: string;
  columns: string[];
  clustered?: boolean;
}

export interface ParsedForeignKey {
  name?: string;
  columns: string[];
  referencedSchema?: string;
  referencedTable: string;
  referencedColumns: string[];
  onDelete?: string;
  onUpdate?: string;
}

export interface ParsedUniqueConstraint {
  name?: string;
  columns: string[];
}

export interface ParsedCheckConstraint {
  name?: string;
  expression: string;
  columnName?: string;
}

export interface ParsedIndex {
  name: string;
  columns: string[];
  unique: boolean;
  clustered?: boolean;
  method?: string;
  includeColumns?: string[];
  whereClause?: string;
  columnSpecs?: string[];
}

export interface ParsedTable {
  schema?: string;
  name: string;
  fullName: string;
  columns: ParsedColumn[];
  primaryKey?: ParsedPrimaryKey;
  foreignKeys: ParsedForeignKey[];
  uniqueConstraints: ParsedUniqueConstraint[];
  checkConstraints: ParsedCheckConstraint[];
  indexes: ParsedIndex[];
}

export interface ParsedSchemaResult {
  dialect: SqlParserDialect;
  tables: ParsedTable[];
  diagnostics: ParserDiagnostic[];
  unsupportedStatements: string[];
}

/**
 * Tokenizes SQL input while preserving accurate 1-based line and column coordinates
 * and skipping comments (`--` and `/* ... *\/`).
 */
export function tokenizeSql(input: string): SqlToken[] {
  return tokenizeSqlWithDiagnostics(input).tokens;
}

function tokenizeSqlWithDiagnostics(input: string): {
  tokens: SqlToken[];
  diagnostics: ParserDiagnostic[];
} {
  const tokens: SqlToken[] = [];
  const diagnostics: ParserDiagnostic[] = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const len = input.length;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < len; k++) {
      if (input[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < len) {
    const ch = input[i];
    const next = input[i + 1];

    // Whitespace
    if (/\s/.test(ch)) {
      advance();
      continue;
    }

    // Single-line comment
    if (ch === '-' && next === '-') {
      while (i < len && input[i] !== '\n') advance();
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const commentLine = line;
      const commentCol = col;
      advance(2);
      while (i < len && !(input[i] === '*' && input[i + 1] === '/')) {
        advance();
      }
      if (i >= len) {
        diagnostics.push({
          severity: 'error',
          message: 'Unterminated block comment (/* ... */).',
          line: commentLine,
          column: commentCol,
        });
      } else {
        advance(2);
      }
      continue;
    }

    const startLine = line;
    const startCol = col;

    // T-SQL N'...' or Postgres E'...' prefixed strings
    if ((ch === 'N' || ch === 'n' || ch === 'E' || ch === 'e') && next === "'") {
      const prefix = ch;
      advance(); // consume prefix
      let str = '';
      let closed = false;
      advance(); // opening quote
      while (i < len) {
        if (input[i] === "'") {
          if (input[i + 1] === "'") {
            str += "'";
            advance(2);
            continue;
          }
          closed = true;
          advance();
          break;
        }
        if ((prefix === 'E' || prefix === 'e') && input[i] === '\\' && i + 1 < len) {
          str += input[i + 1];
          advance(2);
          continue;
        }
        str += input[i];
        advance();
      }
      if (!closed) {
        diagnostics.push({
          severity: 'error',
          message: 'Unterminated string literal.',
          line: startLine,
          column: startCol,
        });
      }
      tokens.push({
        type: 'string',
        value: str,
        raw: `${prefix}'${str.replace(/'/g, "''")}'`,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Single-quoted string
    if (ch === "'") {
      let str = '';
      let closed = false;
      advance();
      while (i < len) {
        if (input[i] === "'") {
          if (input[i + 1] === "'") {
            str += "'";
            advance(2);
            continue;
          }
          closed = true;
          advance();
          break;
        }
        if (input[i] === '\\' && i + 1 < len) {
          str += input[i + 1];
          advance(2);
          continue;
        }
        str += input[i];
        advance();
      }
      if (!closed) {
        diagnostics.push({
          severity: 'error',
          message: 'Unterminated string literal.',
          line: startLine,
          column: startCol,
        });
      }
      tokens.push({
        type: 'string',
        value: str,
        raw: `'${str.replace(/'/g, "''")}'`,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Bracketed identifier [dbo].[Users]
    if (ch === '[') {
      let raw = '[';
      let val = '';
      let closed = false;
      advance();
      while (i < len) {
        if (input[i] === ']') {
          if (input[i + 1] === ']') {
            val += ']';
            raw += ']]';
            advance(2);
            continue;
          }
          raw += ']';
          closed = true;
          advance();
          break;
        }
        val += input[i];
        raw += input[i];
        advance();
      }
      if (!closed) {
        diagnostics.push({
          severity: 'error',
          message: 'Unterminated bracketed identifier [...].',
          line: startLine,
          column: startCol,
        });
      }
      tokens.push({ type: 'quoted_ident', value: val, raw, line: startLine, column: startCol });
      continue;
    }

    // Double-quoted or backtick-quoted identifier
    if (ch === '"' || ch === '`') {
      const quote = ch;
      let raw = quote;
      let val = '';
      let closed = false;
      advance();
      while (i < len) {
        if (input[i] === quote) {
          if (input[i + 1] === quote) {
            val += quote;
            raw += quote + quote;
            advance(2);
            continue;
          }
          raw += quote;
          closed = true;
          advance();
          break;
        }
        val += input[i];
        raw += input[i];
        advance();
      }
      if (!closed) {
        diagnostics.push({
          severity: 'error',
          message: `Unterminated quoted identifier (${quote}...${quote}).`,
          line: startLine,
          column: startCol,
        });
      }
      tokens.push({ type: 'quoted_ident', value: val, raw, line: startLine, column: startCol });
      continue;
    }

    // Numbers (including negative sign only handled as symbol + number if needed)
    if (/[0-9]/.test(ch)) {
      let num = '';
      while (i < len && /[0-9.]/.test(input[i])) {
        if (input[i] === '.' && num.includes('.')) break;
        num += input[i];
        advance();
      }
      tokens.push({ type: 'number', value: num, raw: num, line: startLine, column: startCol });
      continue;
    }

    // PostgreSQL dollar-quoted string: $$...$$ or $tag$...$tag$
    if (ch === '$') {
      const dollarMatch = input.slice(i).match(/^\$([a-zA-Z_][a-zA-Z0-9_]*)?\$/);
      if (dollarMatch) {
        const delim = dollarMatch[0];
        advance(delim.length);
        const closeIdx = input.indexOf(delim, i);
        let str = '';
        if (closeIdx === -1) {
          str = input.slice(i);
          advance(str.length);
          diagnostics.push({
            severity: 'error',
            message: `Unterminated dollar-quoted string (${delim}...${delim}).`,
            line: startLine,
            column: startCol,
          });
          tokens.push({
            type: 'string',
            value: str,
            raw: `${delim}${str}`,
            line: startLine,
            column: startCol,
          });
        } else {
          str = input.slice(i, closeIdx);
          advance(str.length + delim.length);
          tokens.push({
            type: 'string',
            value: str,
            raw: `${delim}${str}${delim}`,
            line: startLine,
            column: startCol,
          });
        }
        continue;
      }
    }

    // Words / unquoted identifiers / keywords
    if (/[a-zA-Z_@$#]/.test(ch)) {
      let word = '';
      while (i < len && /[a-zA-Z0-9_@$#]/.test(input[i])) {
        word += input[i];
        advance();
      }
      tokens.push({ type: 'word', value: word, raw: word, line: startLine, column: startCol });
      continue;
    }

    // Multi-char Postgres type cast `::`
    if (ch === ':' && next === ':') {
      tokens.push({ type: 'symbol', value: '::', raw: '::', line: startLine, column: startCol });
      advance(2);
      continue;
    }

    // Multi-char operators
    if ((ch === '<' || ch === '>' || ch === '!') && (next === '=' || (ch === '<' && next === '>'))) {
      const op = ch + next;
      tokens.push({ type: 'symbol', value: op, raw: op, line: startLine, column: startCol });
      advance(2);
      continue;
    }

    // Single-char symbol
    tokens.push({ type: 'symbol', value: ch, raw: ch, line: startLine, column: startCol });
    advance();
  }

  return { tokens, diagnostics };
}

class TokenCursor {
  private pos = 0;

  constructor(private readonly tokens: SqlToken[]) {}

  get eof(): boolean {
    return this.pos >= this.tokens.length;
  }

  peek(offset = 0): SqlToken | undefined {
    return this.tokens[this.pos + offset];
  }

  next(): SqlToken | undefined {
    return this.tokens[this.pos++];
  }

  isWord(word: string, offset = 0): boolean {
    const tok = this.peek(offset);
    return !!tok && tok.type === 'word' && tok.value.toUpperCase() === word.toUpperCase();
  }

  isSymbol(sym: string, offset = 0): boolean {
    const tok = this.peek(offset);
    return !!tok && tok.type === 'symbol' && tok.value === sym;
  }

  matchWord(word: string): boolean {
    if (this.isWord(word)) {
      this.pos++;
      return true;
    }
    return false;
  }

  matchWords(...words: string[]): boolean {
    for (let k = 0; k < words.length; k++) {
      if (!this.isWord(words[k], k)) return false;
    }
    this.pos += words.length;
    return true;
  }

  matchSymbol(sym: string): boolean {
    if (this.isSymbol(sym)) {
      this.pos++;
      return true;
    }
    return false;
  }

  getIndex(): number {
    return this.pos;
  }

  setIndex(index: number): void {
    this.pos = index;
  }
}

/**
 * Splits a token array into individual top-level statements separated by `;`
 * or T-SQL `GO` batch separators.
 */
function splitStatements(
  tokens: SqlToken[],
  diagnostics: ParserDiagnostic[],
): SqlToken[][] {
  const statements: SqlToken[][] = [];
  let current: SqlToken[] = [];
  const openParens: SqlToken[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'symbol' && tok.value === '(') {
      openParens.push(tok);
    } else if (tok.type === 'symbol' && tok.value === ')') {
      if (openParens.length > 0) {
        openParens.pop();
      } else {
        diagnostics.push({
          severity: 'error',
          message: 'Unmatched closing parenthesis ")".',
          line: tok.line,
          column: tok.column,
        });
      }
    }

    if (openParens.length === 0 && tok.type === 'symbol' && tok.value === ';') {
      if (current.length > 0) {
        statements.push(current);
        current = [];
      }
      continue;
    }

    // Handle standalone T-SQL GO separator at statement boundary
    if (
      openParens.length === 0 &&
      current.length === 0 &&
      tok.type === 'word' &&
      tok.value.toUpperCase() === 'GO'
    ) {
      continue;
    }
    if (
      openParens.length === 0 &&
      tok.type === 'word' &&
      tok.value.toUpperCase() === 'GO' &&
      (i === 0 || tokens[i - 1].line < tok.line) &&
      (i + 1 >= tokens.length || tokens[i + 1].line > tok.line)
    ) {
      if (current.length > 0) {
        statements.push(current);
        current = [];
      }
      continue;
    }

    current.push(tok);
  }

  if (openParens.length > 0) {
    const unclosed = openParens[openParens.length - 1];
    diagnostics.push({
      severity: 'error',
      message: 'Unclosed parenthesis "(" in SQL statement.',
      line: unclosed.line,
      column: unclosed.column,
    });
  }

  if (current.length > 0) {
    statements.push(current);
  }

  return statements;
}

function readIdentifier(cursor: TokenCursor): string | null {
  const tok = cursor.peek();
  if (!tok) return null;
  if (tok.type === 'quoted_ident' || tok.type === 'word') {
    cursor.next();
    return tok.value;
  }
  return null;
}

function readQualifiedName(cursor: TokenCursor): { schema?: string; name: string; fullName: string } | null {
  const parts: string[] = [];
  const first = readIdentifier(cursor);
  if (!first) return null;
  parts.push(first);

  while (cursor.matchSymbol('.')) {
    const part = readIdentifier(cursor);
    if (!part) break;
    parts.push(part);
  }

  const name = parts[parts.length - 1];
  const schema = parts.length >= 2 ? parts[parts.length - 2] : undefined;
  return {
    schema,
    name,
    fullName: schema ? `${schema}.${name}` : name,
  };
}

function readBalancedParenthesizedTokens(cursor: TokenCursor): SqlToken[] | null {
  if (!cursor.matchSymbol('(')) return null;
  const inner: SqlToken[] = [];
  let depth = 1;
  while (!cursor.eof && depth > 0) {
    const tok = cursor.next()!;
    if (tok.type === 'symbol' && tok.value === '(') {
      depth++;
      inner.push(tok);
    } else if (tok.type === 'symbol' && tok.value === ')') {
      depth--;
      if (depth > 0) inner.push(tok);
    } else {
      inner.push(tok);
    }
  }
  return depth === 0 ? inner : null;
}

function splitTopLevelCommas(tokens: SqlToken[]): SqlToken[][] {
  const groups: SqlToken[][] = [];
  let current: SqlToken[] = [];
  let depth = 0;

  for (const tok of tokens) {
    if (tok.type === 'symbol' && tok.value === '(') depth++;
    else if (tok.type === 'symbol' && tok.value === ')' && depth > 0) depth--;

    if (depth === 0 && tok.type === 'symbol' && tok.value === ',') {
      if (current.length > 0) {
        groups.push(current);
        current = [];
      }
    } else {
      current.push(tok);
    }
  }

  if (current.length > 0) {
    groups.push(current);
  }

  return groups;
}

function tokensToRawString(tokens: SqlToken[]): string {
  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = tokens[i - 1];
    if (i > 0) {
      const noSpaceBefore =
        tok.value === ',' ||
        tok.value === ')' ||
        tok.value === '.' ||
        tok.value === '::' ||
        (tok.value === '(' && prev?.type === 'word' && !isSqlKeywordRequiringSpaceBeforeParen(prev.value));
      const noSpaceAfter =
        prev?.value === '(' ||
        prev?.value === '.' ||
        prev?.value === '::' ||
        ((prev?.value === '-' || prev?.value === '+') &&
          tok.type === 'number' &&
          (i === 1 || tokens[i - 2]?.value === '(' || tokens[i - 2]?.value === ','));
      if (!noSpaceBefore && !noSpaceAfter) {
        out += ' ';
      }
    }
    out += tok.raw;
  }
  return out.trim();
}

function isSqlKeywordRequiringSpaceBeforeParen(word: string): boolean {
  const upper = word.toUpperCase();
  return ['IN', 'AS', 'DEFAULT', 'CHECK', 'VALUES', 'REFERENCES', 'KEY', 'PRIMARY', 'FOREIGN', 'UNIQUE'].includes(upper);
}

const MULTIWORD_TYPES = [
  ['DOUBLE', 'PRECISION'],
  ['CHARACTER', 'VARYING'],
  ['NATIONAL', 'CHARACTER', 'VARYING'],
  ['NATIONAL', 'CHARACTER'],
  ['NATIONAL', 'VARCHAR'],
  ['BIT', 'VARYING'],
];

const COLUMN_CONSTRAINT_STOP_WORDS = new Set([
  'NOT',
  'NULL',
  'PRIMARY',
  'UNIQUE',
  'DEFAULT',
  'IDENTITY',
  'AUTO_INCREMENT',
  'AUTOINCREMENT',
  'GENERATED',
  'CONSTRAINT',
  'REFERENCES',
  'CHECK',
  'COLLATE',
  'COMMENT',
  'ON',
  'AS',
]);

export function normalizeSqlExpression(expr: string): string {
  const { tokens } = tokenizeSqlWithDiagnostics(expr);
  let slice = tokens;
  while (
    slice.length >= 2 &&
    slice[0].type === 'symbol' &&
    slice[0].value === '(' &&
    slice[slice.length - 1].type === 'symbol' &&
    slice[slice.length - 1].value === ')'
  ) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < slice.length - 1; i++) {
      if (slice[i].type === 'symbol' && slice[i].value === '(') depth++;
      else if (slice[i].type === 'symbol' && slice[i].value === ')') depth--;
      if (depth === 0) {
        wrapsAll = false;
        break;
      }
    }
    if (!wrapsAll) break;
    slice = slice.slice(1, -1);
  }

  return slice
    .map((t) => {
      if (t.type === 'word' || t.type === 'quoted_ident') {
        return t.value.toLowerCase();
      }
      return t.raw;
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDataType(
  cursor: TokenCursor,
  diagnostics?: ParserDiagnostic[],
): {
  baseType: string;
  dataType: string;
  fullType: string;
  length?: number | 'max';
  precision?: number;
  scale?: number;
} | null {
  const first = cursor.peek();
  if (!first || (first.type !== 'word' && first.type !== 'quoted_ident')) return null;

  let baseParts: string[] = [];

  // Check explicit multi-word types first
  let matchedMulti = false;
  for (const seq of MULTIWORD_TYPES) {
    if (cursor.matchWords(...seq)) {
      baseParts = [...seq];
      matchedMulti = true;
      break;
    }
  }

  if (!matchedMulti) {
    const tok = cursor.next()!;
    baseParts.push(tok.value);

    // Handle TIMESTAMP/TIME WITH[OUT] TIME ZONE
    if (
      (tok.value.toUpperCase() === 'TIMESTAMP' || tok.value.toUpperCase() === 'TIME') &&
      (cursor.isWord('WITH') || cursor.isWord('WITHOUT'))
    ) {
      if (cursor.matchWords('WITH', 'TIME', 'ZONE')) {
        baseParts.push('WITH', 'TIME', 'ZONE');
      } else if (cursor.matchWords('WITHOUT', 'TIME', 'ZONE')) {
        baseParts.push('WITHOUT', 'TIME', 'ZONE');
      }
    }
  }

  // Optional parenthesized args e.g. VARCHAR(255), DECIMAL(18, 2), NVARCHAR(MAX), TIMESTAMP(6)
  let length: number | 'max' | undefined;
  let precision: number | undefined;
  let scale: number | undefined;
  let argsRaw = '';

  if (cursor.isSymbol('(')) {
    const parenTok = cursor.peek()!;
    const argTokens = readBalancedParenthesizedTokens(cursor);
    if (!argTokens) {
      diagnostics?.push({
        severity: 'error',
        message: `Unclosed parenthesis in type specification "${baseParts.join(' ')}".`,
        line: parenTok.line,
        column: parenTok.column,
      });
      return null;
    }
    const argGroups = splitTopLevelCommas(argTokens);
    argsRaw = `(${argGroups.map((g) => tokensToRawString(g)).join(', ')})`;
    if (argGroups.length === 1) {
      const val = tokensToRawString(argGroups[0]);
      if (/^\d+$/.test(val)) {
        length = parseInt(val, 10);
        precision = length;
      } else if (/^max$/i.test(val)) {
        length = 'max';
      }
    } else if (argGroups.length >= 2) {
      const p = tokensToRawString(argGroups[0]);
      const s = tokensToRawString(argGroups[1]);
      if (/^\d+$/.test(p)) precision = parseInt(p, 10);
      if (/^\d+$/.test(s)) scale = parseInt(s, 10);
    }
  }

  // Handle trailing TIMESTAMP(6) WITH TIME ZONE in Postgres
  if (
    baseParts[0].toUpperCase() === 'TIMESTAMP' &&
    baseParts.length === 1 &&
    (cursor.isWord('WITH') || cursor.isWord('WITHOUT'))
  ) {
    if (cursor.matchWords('WITH', 'TIME', 'ZONE')) {
      baseParts.push('WITH', 'TIME', 'ZONE');
    } else if (cursor.matchWords('WITHOUT', 'TIME', 'ZONE')) {
      baseParts.push('WITHOUT', 'TIME', 'ZONE');
    }
  }

  // Handle MySQL UNSIGNED / SIGNED / ZEROFILL
  const suffixParts: string[] = [];
  if (cursor.matchWord('UNSIGNED')) suffixParts.push('UNSIGNED');
  else if (cursor.matchWord('SIGNED')) suffixParts.push('SIGNED');
  if (cursor.matchWord('ZEROFILL')) suffixParts.push('ZEROFILL');

  // Handle PostgreSQL array syntax `text[]`
  // Note: the tokenizer scans `[]` as a quoted_ident with raw === '[]'.
  let arraySuffix = '';
  if (cursor.peek()?.type === 'quoted_ident' && cursor.peek()?.raw === '[]') {
    cursor.next();
    arraySuffix = '[]';
  } else if (cursor.isSymbol('[') && cursor.peek(1)?.value === ']') {
    cursor.next();
    cursor.next();
    arraySuffix = '[]';
  }

  const baseType = baseParts.join(' ');
  const suffix = suffixParts.length > 0 ? ` ${suffixParts.join(' ')}` : '';
  const dataType = `${baseType}${argsRaw}${arraySuffix}`;
  const fullType = `${dataType}${suffix}`;

  return { baseType, dataType, fullType, length, precision, scale };
}

function readReferentialActions(cursor: TokenCursor): { onDelete?: string; onUpdate?: string } {
  let onDelete: string | undefined;
  let onUpdate: string | undefined;

  const readAction = (): string | undefined => {
    if (cursor.matchWords('SET', 'NULL')) return 'SET NULL';
    if (cursor.matchWords('SET', 'DEFAULT')) return 'SET DEFAULT';
    if (cursor.matchWords('NO', 'ACTION')) return 'NO ACTION';
    if (cursor.matchWord('CASCADE')) return 'CASCADE';
    if (cursor.matchWord('RESTRICT')) return 'RESTRICT';
    return undefined;
  };

  while (cursor.isWord('ON')) {
    const saved = cursor.getIndex();
    cursor.next(); // ON
    if (cursor.matchWord('DELETE')) {
      const action = readAction();
      if (action) {
        onDelete = action;
        continue;
      }
    } else if (cursor.matchWord('UPDATE')) {
      const action = readAction();
      if (action) {
        onUpdate = action;
        continue;
      }
    }
    cursor.setIndex(saved);
    break;
  }

  return { onDelete, onUpdate };
}

function parseColumnList(tokens: SqlToken[]): string[] {
  const groups = splitTopLevelCommas(tokens);
  return groups
    .map((group) => {
      const first = group[0];
      if (!first) return '';
      return first.value;
    })
    .filter(Boolean);
}

function parseIndexColModifiers(cursor: TokenCursor): string {
  const mods: string[] = [];
  if (cursor.matchWord('DESC')) {
    mods.push('DESC');
  } else {
    cursor.matchWord('ASC');
  }
  if (cursor.matchWords('NULLS', 'FIRST')) mods.push('NULLS FIRST');
  else if (cursor.matchWords('NULLS', 'LAST')) mods.push('NULLS LAST');
  return mods.join(' ');
}

function parseIndexColumnList(tokens: SqlToken[]): { columns: string[]; columnSpecs?: string[] } {
  const groups = splitTopLevelCommas(tokens);
  const columns: string[] = [];
  const specs: string[] = [];
  let hasNonDefaultSpec = false;

  for (const group of groups) {
    if (group.length === 0) continue;
    const cursor = new TokenCursor(group);
    const first = cursor.peek()!;
    if (
      (first.type === 'word' || first.type === 'quoted_ident') &&
      cursor.peek(1)?.type === 'symbol' &&
      cursor.peek(1)?.value === '('
    ) {
      const nameTok = cursor.next()!;
      const inner = readBalancedParenthesizedTokens(cursor);
      const innerStr = inner ? tokensToRawString(inner) : '';
      if (/^\d+$/.test(innerStr)) {
        columns.push(nameTok.value);
        const dir = parseIndexColModifiers(cursor);
        hasNonDefaultSpec = true;
        specs.push(dir ? `${nameTok.value}(${innerStr}) ${dir}` : `${nameTok.value}(${innerStr})`);
      } else {
        const exprName = `${nameTok.value}(${innerStr})`;
        columns.push(exprName);
        const dir = parseIndexColModifiers(cursor);
        if (dir) {
          hasNonDefaultSpec = true;
          specs.push(`${exprName} ${dir}`);
        } else {
          specs.push(exprName);
        }
      }
      continue;
    }

    if (first.type === 'word' || first.type === 'quoted_ident') {
      cursor.next();
      columns.push(first.value);
      const dir = parseIndexColModifiers(cursor);
      if (dir) {
        hasNonDefaultSpec = true;
        specs.push(`${first.value} ${dir}`);
      } else {
        specs.push(first.value);
      }
    } else {
      const raw = tokensToRawString(group);
      columns.push(raw);
      specs.push(raw);
      hasNonDefaultSpec = true;
    }
  }

  return hasNonDefaultSpec ? { columns, columnSpecs: specs } : { columns };
}

function readDefaultExpression(
  cursor: TokenCursor,
  diagnostics?: ParserDiagnostic[],
  columnName?: string,
): string | undefined {
  if (cursor.isSymbol('(')) {
    const parenTok = cursor.peek()!;
    const inner = readBalancedParenthesizedTokens(cursor);
    if (!inner) {
      diagnostics?.push({
        severity: 'error',
        message: `Unclosed parenthesis in DEFAULT expression${columnName ? ` on column "${columnName}"` : ''}.`,
        line: parenTok.line,
        column: parenTok.column,
      });
      return undefined;
    }
    return `(${tokensToRawString(inner)})`;
  }

  const exprTokens: SqlToken[] = [];
  while (!cursor.eof) {
    const tok = cursor.peek()!;
    if (tok.type === 'word' && COLUMN_CONSTRAINT_STOP_WORDS.has(tok.value.toUpperCase())) {
      break;
    }
    cursor.next();
    exprTokens.push(tok);
    // Support unary +/- before numeric literal (e.g. DEFAULT -1)
    if (
      exprTokens.length === 1 &&
      (tok.value === '-' || tok.value === '+') &&
      cursor.peek()?.type === 'number'
    ) {
      exprTokens.push(cursor.next()!);
    }
    if (cursor.isSymbol('(')) {
      const parenTok = cursor.peek()!;
      const args = readBalancedParenthesizedTokens(cursor);
      if (!args) {
        diagnostics?.push({
          severity: 'error',
          message: `Unclosed parenthesis in DEFAULT expression${columnName ? ` on column "${columnName}"` : ''}.`,
          line: parenTok.line,
          column: parenTok.column,
        });
        return undefined;
      }
      exprTokens.push(
        { type: 'symbol', value: '(', raw: '(', line: tok.line, column: tok.column },
        ...args,
        { type: 'symbol', value: ')', raw: ')', line: tok.line, column: tok.column },
      );
    }
    // Check for Postgres type cast e.g. 'active'::text, 'free'::character varying, '{}'::text[]
    while (cursor.isSymbol('::')) {
      exprTokens.push(cursor.next()!);
      const castType = parseDataType(cursor, diagnostics);
      if (castType) {
        exprTokens.push({
          type: 'word',
          value: castType.fullType,
          raw: castType.fullType,
          line: tok.line,
          column: tok.column,
        });
      } else if (cursor.peek()) {
        exprTokens.push(cursor.next()!);
      }
    }
    // Single literal/function call stops unless followed by operators
    const next = cursor.peek();
    if (!next || !['+', '-', '*', '/', '||'].includes(next.value)) {
      break;
    }
  }

  const raw = tokensToRawString(exprTokens);
  return raw || undefined;
}

function parseColumnDefinition(
  tokens: SqlToken[],
  diagnostics: ParserDiagnostic[],
): ParsedColumn | null {
  const cursor = new TokenCursor(tokens);
  const name = readIdentifier(cursor);
  if (!name) return null;

  let typeInfo: ReturnType<typeof parseDataType> = null;
  let computedExpression: string | undefined;
  let generatedStorage: ParsedColumn['generatedStorage'];

  if (cursor.isWord('AS') && cursor.peek(1)?.value === '(') {
    const asTok = cursor.next()!;
    const expr = readBalancedParenthesizedTokens(cursor);
    if (!expr) {
      diagnostics.push({
        severity: 'error',
        message: `Unclosed parenthesis in computed column expression for "${name}".`,
        line: asTok.line,
        column: asTok.column,
      });
      return null;
    }
    computedExpression = tokensToRawString(expr);
    if (cursor.matchWord('PERSISTED')) generatedStorage = 'PERSISTED';
    else if (cursor.matchWord('STORED')) generatedStorage = 'STORED';
    else if (cursor.matchWord('VIRTUAL')) generatedStorage = 'VIRTUAL';

    diagnostics.push({
      severity: 'warning',
      message: `Computed/generated column expression for "${name}" (${computedExpression}) is parsed as metadata only.`,
      line: asTok.line,
      column: asTok.column,
    });
    typeInfo = {
      baseType: 'COMPUTED',
      dataType: `AS (${computedExpression})`,
      fullType: `AS (${computedExpression})${generatedStorage ? ` ${generatedStorage}` : ''}`,
    };
  } else {
    typeInfo = parseDataType(cursor, diagnostics);
    if (!typeInfo) {
      const tok = cursor.peek() ?? tokens[0];
      diagnostics.push({
        severity: 'error',
        message: `Could not parse data type for column "${name}".`,
        line: tok.line,
        column: tok.column,
        statement: tokensToRawString(tokens),
      });
      return null;
    }
  }

  const baseUpper = typeInfo.baseType.toUpperCase();
  let isIdentity =
    baseUpper === 'SERIAL' ||
    baseUpper === 'BIGSERIAL' ||
    baseUpper === 'SMALLSERIAL';
  let isPrimaryKey = false;
  let isUnique = false;
  let nullable = computedExpression ? true : true;
  let explicitNullability = false;
  let defaultValue: string | undefined;
  let checkExpression: string | undefined;
  let checkConstraintName: string | undefined;
  let uniqueConstraintName: string | undefined;
  let references: ParsedColumn['references'];
  let pendingConstraintName: string | undefined;

  while (!cursor.eof) {
    if (cursor.matchWords('CONSTRAINT')) {
      const cName = readIdentifier(cursor);
      if (!cName) {
        const tok = cursor.peek() ?? tokens[0];
        diagnostics.push({
          severity: 'error',
          message: `Expected constraint name after CONSTRAINT on column "${name}".`,
          line: tok.line,
          column: tok.column,
        });
        break;
      }
      pendingConstraintName = cName;
      continue;
    }

    if (cursor.matchWord('NOT')) {
      if (cursor.matchWord('NULL')) {
        nullable = false;
        explicitNullability = true;
        pendingConstraintName = undefined;
        continue;
      }
      const tok = cursor.peek() ?? tokens[0];
      diagnostics.push({
        severity: 'error',
        message: `Expected NULL after NOT on column "${name}".`,
        line: tok.line,
        column: tok.column,
      });
      break;
    }

    if (cursor.matchWord('NULL')) {
      nullable = true;
      explicitNullability = true;
      pendingConstraintName = undefined;
      continue;
    }

    if (cursor.matchWord('PRIMARY')) {
      if (!cursor.matchWord('KEY')) {
        const tok = cursor.peek() ?? tokens[0];
        diagnostics.push({
          severity: 'error',
          message: `Expected KEY after PRIMARY on column "${name}".`,
          line: tok.line,
          column: tok.column,
        });
        break;
      }
      isPrimaryKey = true;
      if (!explicitNullability) nullable = false;
      cursor.matchWord('CLUSTERED') || cursor.matchWord('NONCLUSTERED');
      cursor.matchWord('AUTOINCREMENT');
      pendingConstraintName = undefined;
      continue;
    }

    if (cursor.matchWord('UNIQUE')) {
      isUnique = true;
      if (pendingConstraintName) uniqueConstraintName = pendingConstraintName;
      pendingConstraintName = undefined;
      cursor.matchWord('CLUSTERED') || cursor.matchWord('NONCLUSTERED');
      continue;
    }

    if (cursor.matchWord('IDENTITY')) {
      isIdentity = true;
      if (cursor.isSymbol('(')) {
        const parenTok = cursor.peek()!;
        if (!readBalancedParenthesizedTokens(cursor)) {
          diagnostics.push({
            severity: 'error',
            message: `Unclosed parenthesis in IDENTITY(...) on column "${name}".`,
            line: parenTok.line,
            column: parenTok.column,
          });
          break;
        }
      }
      continue;
    }

    if (cursor.matchWord('AUTO_INCREMENT') || cursor.matchWord('AUTOINCREMENT')) {
      isIdentity = true;
      continue;
    }

    if (cursor.matchWords('GENERATED', 'ALWAYS', 'AS', 'IDENTITY') || cursor.matchWords('GENERATED', 'BY', 'DEFAULT', 'AS', 'IDENTITY')) {
      isIdentity = true;
      if (cursor.isSymbol('(')) {
        const parenTok = cursor.peek()!;
        if (!readBalancedParenthesizedTokens(cursor)) {
          diagnostics.push({
            severity: 'error',
            message: `Unclosed parenthesis in GENERATED AS IDENTITY on column "${name}".`,
            line: parenTok.line,
            column: parenTok.column,
          });
          break;
        }
      }
      continue;
    }

    if (cursor.matchWords('GENERATED', 'ALWAYS', 'AS') || (cursor.isWord('AS') && cursor.peek(1)?.value === '(')) {
      if (cursor.isWord('AS')) cursor.next();
      const tok = cursor.peek() ?? tokens[0];
      if (cursor.isSymbol('(')) {
        const expr = readBalancedParenthesizedTokens(cursor);
        if (!expr) {
          diagnostics.push({
            severity: 'error',
            message: `Unclosed parenthesis in GENERATED expression on column "${name}".`,
            line: tok.line,
            column: tok.column,
          });
          break;
        }
        computedExpression = tokensToRawString(expr);
        if (cursor.matchWord('STORED')) generatedStorage = 'STORED';
        else if (cursor.matchWord('VIRTUAL')) generatedStorage = 'VIRTUAL';
        else if (cursor.matchWord('PERSISTED')) generatedStorage = 'PERSISTED';
        diagnostics.push({
          severity: 'warning',
          message: `Computed/generated column expression for "${name}" (${computedExpression}) is parsed as metadata only.`,
          line: tok.line,
          column: tok.column,
        });
        continue;
      }
      diagnostics.push({
        severity: 'error',
        message: `Expected parenthesized expression after GENERATED ALWAYS AS on column "${name}".`,
        line: tok.line,
        column: tok.column,
      });
      break;
    }

    if (cursor.matchWord('DEFAULT')) {
      const defTok = cursor.peek() ?? tokens[0];
      defaultValue = readDefaultExpression(cursor, diagnostics, name);
      if (!defaultValue) {
        diagnostics.push({
          severity: 'error',
          message: `Expected expression after DEFAULT on column "${name}".`,
          line: defTok.line,
          column: defTok.column,
        });
        break;
      }
      pendingConstraintName = undefined;
      continue;
    }

    if (cursor.matchWord('CHECK')) {
      const checkTok = cursor.peek() ?? tokens[0];
      const expr = readBalancedParenthesizedTokens(cursor);
      if (!expr || expr.length === 0) {
        diagnostics.push({
          severity: 'error',
          message: `Expected parenthesized expression after CHECK on column "${name}".`,
          line: checkTok.line,
          column: checkTok.column,
        });
        break;
      }
      checkExpression = tokensToRawString(expr);
      if (pendingConstraintName) checkConstraintName = pendingConstraintName;
      pendingConstraintName = undefined;
      cursor.matchWords('NOT', 'FOR', 'REPLICATION');
      cursor.matchWords('NOT', 'VALID');
      cursor.matchWords('NOT', 'ENFORCED') || cursor.matchWord('ENFORCED');
      continue;
    }

    if (cursor.matchWord('REFERENCES')) {
      const refTok = cursor.peek() ?? tokens[0];
      const target = readQualifiedName(cursor);
      if (!target) {
        diagnostics.push({
          severity: 'error',
          message: `Expected referenced table name after REFERENCES on column "${name}".`,
          line: refTok.line,
          column: refTok.column,
        });
        break;
      }
      let refCols: string[] = [];
      if (cursor.isSymbol('(')) {
        const colsTokens = readBalancedParenthesizedTokens(cursor);
        if (!colsTokens || colsTokens.length === 0) {
          diagnostics.push({
            severity: 'error',
            message: `Invalid referenced column list on column "${name}".`,
            line: refTok.line,
            column: refTok.column,
          });
          break;
        }
        refCols = parseColumnList(colsTokens);
      }
      const actions = readReferentialActions(cursor);
      pendingConstraintName = undefined;
      references = {
        schema: target.schema,
        table: target.name,
        columns: refCols,
        onDelete: actions.onDelete,
        onUpdate: actions.onUpdate,
      };
      continue;
    }

    if (cursor.matchWords('CHARACTER', 'SET') || cursor.matchWord('CHARSET')) {
      readIdentifier(cursor);
      continue;
    }

    if (cursor.matchWord('COLLATE')) {
      readIdentifier(cursor);
      continue;
    }

    if (cursor.matchWord('COMMENT')) {
      cursor.next();
      continue;
    }

    if (cursor.matchWords('ON', 'UPDATE')) {
      // e.g. MySQL ON UPDATE CURRENT_TIMESTAMP
      const updTok = cursor.peek() ?? tokens[0];
      if (!readDefaultExpression(cursor, diagnostics, name)) {
        diagnostics.push({
          severity: 'error',
          message: `Expected expression after ON UPDATE on column "${name}".`,
          line: updTok.line,
          column: updTok.column,
        });
        break;
      }
      continue;
    }

    if (cursor.matchWord('WITH')) {
      if (cursor.isSymbol('(')) {
        readBalancedParenthesizedTokens(cursor);
      } else {
        cursor.matchWord('VALUES');
      }
      continue;
    }

    // Consume unrecognized column modifier token safely
    const unknown = cursor.next()!;
    diagnostics.push({
      severity: 'warning',
      message: `Unsupported or unrecognized modifier "${unknown.raw}" on column "${name}".`,
      line: unknown.line,
      column: unknown.column,
    });
  }

  return {
    name,
    dataType: typeInfo.dataType,
    baseType: typeInfo.baseType,
    fullType: typeInfo.fullType,
    length: typeInfo.length,
    precision: typeInfo.precision,
    scale: typeInfo.scale,
    nullable,
    isPrimaryKey,
    isIdentity,
    isUnique,
    defaultValue,
    checkExpression,
    checkConstraintName,
    uniqueConstraintName,
    computedExpression,
    generatedStorage,
    references,
  };
}

function consumeConstraintTrailingOptions(cursor: TokenCursor): void {
  while (!cursor.eof) {
    if (cursor.matchWords('NOT', 'FOR', 'REPLICATION')) continue;
    if (cursor.matchWords('NOT', 'VALID')) continue;
    if (cursor.matchWords('NOT', 'DEFERRABLE') || cursor.matchWord('DEFERRABLE')) continue;
    if (cursor.matchWords('INITIALLY', 'DEFERRED') || cursor.matchWords('INITIALLY', 'IMMEDIATE')) continue;
    if (cursor.matchWords('MATCH', 'FULL') || cursor.matchWords('MATCH', 'SIMPLE') || cursor.matchWords('MATCH', 'PARTIAL')) continue;
    if (cursor.matchWords('NOT', 'ENFORCED') || cursor.matchWord('ENFORCED')) continue;
    if (cursor.matchWord('ENABLE') || cursor.matchWord('DISABLE') || cursor.matchWord('VALIDATE') || cursor.matchWord('NOVALIDATE')) continue;
    if (cursor.matchWord('USING')) {
      readIdentifier(cursor);
      continue;
    }
    if (cursor.matchWord('WITH')) {
      if (cursor.isSymbol('(')) {
        readBalancedParenthesizedTokens(cursor);
      } else {
        cursor.matchWord('NOCHECK') || cursor.matchWord('CHECK');
      }
      continue;
    }
    if (cursor.matchWord('ON')) {
      readIdentifier(cursor);
      continue;
    }
    if (cursor.matchWord('COMMENT')) {
      cursor.next();
      continue;
    }
    if (cursor.matchWord('KEY_BLOCK_SIZE')) {
      cursor.matchSymbol('=');
      cursor.next();
      continue;
    }
    if (cursor.matchWord('INCLUDE')) {
      if (cursor.isSymbol('(')) readBalancedParenthesizedTokens(cursor);
      continue;
    }
    if (cursor.matchWord('TABLESPACE')) {
      readIdentifier(cursor);
      continue;
    }
    break;
  }
}

function parseTableConstraint(
  tokens: SqlToken[],
  table: ParsedTable,
  diagnostics: ParserDiagnostic[],
): boolean {
  const cursor = new TokenCursor(tokens);
  let constraintName: string | undefined;

  if (cursor.matchWord('CONSTRAINT')) {
    constraintName = readIdentifier(cursor) ?? undefined;
    if (!constraintName) {
      diagnostics.push({
        severity: 'error',
        message: `Expected constraint name after CONSTRAINT in table "${table.fullName}".`,
        line: tokens[0].line,
        column: tokens[0].column,
      });
      return true;
    }
  }

  if (cursor.matchWords('PRIMARY', 'KEY')) {
    let clustered: boolean | undefined;
    if (cursor.matchWord('CLUSTERED')) clustered = true;
    else if (cursor.matchWord('NONCLUSTERED')) clustered = false;

    if (cursor.matchWord('USING')) readIdentifier(cursor);

    const colsTok = readBalancedParenthesizedTokens(cursor);
    const columns = colsTok ? parseColumnList(colsTok) : [];
    if (!colsTok || columns.length === 0) {
      diagnostics.push({
        severity: 'error',
        message: `Incomplete PRIMARY KEY constraint in table "${table.fullName}".`,
        line: tokens[0].line,
        column: tokens[0].column,
      });
      return true;
    }
    consumeConstraintTrailingOptions(cursor);
    if (!cursor.eof) {
      const extra = cursor.peek()!;
      diagnostics.push({
        severity: 'error',
        message: `Unexpected token "${extra.raw}" in PRIMARY KEY constraint of table "${table.fullName}".`,
        line: extra.line,
        column: extra.column,
      });
    }
    table.primaryKey = { name: constraintName, columns, clustered };
    return true;
  }

  if (cursor.matchWords('FOREIGN', 'KEY')) {
    if (!cursor.isSymbol('(')) {
      readIdentifier(cursor); // Optional MySQL index name
    }
    const colsTok = readBalancedParenthesizedTokens(cursor);
    const columns = colsTok ? parseColumnList(colsTok) : [];
    if (colsTok && columns.length > 0 && cursor.matchWord('REFERENCES')) {
      const refTarget = readQualifiedName(cursor);
      let referencedColumns: string[] = [];
      let refColsValid = true;
      if (cursor.isSymbol('(')) {
        const refColsTok = readBalancedParenthesizedTokens(cursor);
        if (!refColsTok || refColsTok.length === 0) {
          refColsValid = false;
        } else {
          referencedColumns = parseColumnList(refColsTok);
        }
      }
      const actions = readReferentialActions(cursor);
      consumeConstraintTrailingOptions(cursor);
      if (refTarget && refColsValid) {
        if (!cursor.eof) {
          const extra = cursor.peek()!;
          diagnostics.push({
            severity: 'error',
            message: `Unexpected token "${extra.raw}" in FOREIGN KEY constraint of table "${table.fullName}".`,
            line: extra.line,
            column: extra.column,
          });
        }
        table.foreignKeys.push({
          name: constraintName,
          columns,
          referencedSchema: refTarget.schema,
          referencedTable: refTarget.name,
          referencedColumns,
          onDelete: actions.onDelete,
          onUpdate: actions.onUpdate,
        });
        return true;
      }
    }
    diagnostics.push({
      severity: 'error',
      message: `Incomplete FOREIGN KEY constraint in table "${table.fullName}".`,
      line: tokens[0].line,
      column: tokens[0].column,
    });
    return true;
  }

  if (cursor.matchWord('UNIQUE')) {
    cursor.matchWord('KEY') || cursor.matchWord('INDEX');
    cursor.matchWord('CLUSTERED') || cursor.matchWord('NONCLUSTERED');
    if (!cursor.isSymbol('(') && !cursor.isWord('USING')) {
      const idxName = readIdentifier(cursor);
      if (idxName && !constraintName) constraintName = idxName;
    }
    if (cursor.matchWord('USING')) readIdentifier(cursor);
    const colsTok = readBalancedParenthesizedTokens(cursor);
    const columns = colsTok ? parseColumnList(colsTok) : [];
    if (!colsTok || columns.length === 0) {
      diagnostics.push({
        severity: 'error',
        message: `Incomplete UNIQUE constraint in table "${table.fullName}".`,
        line: tokens[0].line,
        column: tokens[0].column,
      });
      return true;
    }
    consumeConstraintTrailingOptions(cursor);
    if (!cursor.eof) {
      const extra = cursor.peek()!;
      diagnostics.push({
        severity: 'error',
        message: `Unexpected token "${extra.raw}" in UNIQUE constraint of table "${table.fullName}".`,
        line: extra.line,
        column: extra.column,
      });
    }
    table.uniqueConstraints.push({ name: constraintName, columns });
    return true;
  }

  if (cursor.matchWord('CHECK')) {
    const exprTok = readBalancedParenthesizedTokens(cursor);
    if (!exprTok || exprTok.length === 0) {
      diagnostics.push({
        severity: 'error',
        message: `Incomplete CHECK constraint in table "${table.fullName}".`,
        line: tokens[0].line,
        column: tokens[0].column,
      });
      return true;
    }
    consumeConstraintTrailingOptions(cursor);
    if (!cursor.eof) {
      const extra = cursor.peek()!;
      diagnostics.push({
        severity: 'error',
        message: `Unexpected token "${extra.raw}" in CHECK constraint of table "${table.fullName}".`,
        line: extra.line,
        column: extra.column,
      });
    }
    table.checkConstraints.push({
      name: constraintName,
      expression: tokensToRawString(exprTok),
    });
    return true;
  }

  let indexMethod: string | undefined;
  if (cursor.matchWord('FULLTEXT')) {
    indexMethod = 'FULLTEXT';
    cursor.matchWord('INDEX') || cursor.matchWord('KEY');
  } else if (cursor.matchWord('SPATIAL')) {
    indexMethod = 'SPATIAL';
    cursor.matchWord('INDEX') || cursor.matchWord('KEY');
  } else if (cursor.matchWord('INDEX') || cursor.matchWord('KEY')) {
    indexMethod = undefined;
  } else {
    if (constraintName) {
      const next = cursor.peek();
      diagnostics.push({
        severity: 'warning',
        blocking: true,
        message: `Unsupported table constraint "${constraintName}" (${next?.raw ?? 'unknown'}) in table "${table.fullName}".`,
        line: tokens[0].line,
        column: tokens[0].column,
      });
      return true;
    }
    return false;
  }

  const explicitIdxName =
    !cursor.isSymbol('(') && !cursor.isWord('USING') ? readIdentifier(cursor) : null;
  if (cursor.matchWord('USING')) {
    indexMethod = readIdentifier(cursor) ?? indexMethod;
  }
  const colsTok = readBalancedParenthesizedTokens(cursor);
  const parsedCols = colsTok ? parseIndexColumnList(colsTok) : { columns: [] };
  if (!colsTok || parsedCols.columns.length === 0) {
    diagnostics.push({
      severity: 'error',
      message: `Incomplete INDEX definition in table "${table.fullName}".`,
      line: tokens[0].line,
      column: tokens[0].column,
    });
    return true;
  }
  if (cursor.matchWord('USING')) {
    indexMethod = readIdentifier(cursor) ?? indexMethod;
  }
  consumeConstraintTrailingOptions(cursor);
  const idxName = explicitIdxName ?? constraintName ?? `idx_${parsedCols.columns.join('_')}`;
  const indexObj: ParsedIndex = {
    name: idxName,
    columns: parsedCols.columns,
    unique: false,
    clustered: undefined,
  };
  if (indexMethod) indexObj.method = indexMethod;
  if (parsedCols.columnSpecs) indexObj.columnSpecs = parsedCols.columnSpecs;
  table.indexes.push(indexObj);
  return true;
}

function isTableConstraintStart(tokens: SqlToken[]): boolean {
  if (tokens.length === 0) return false;
  const firstUpper = tokens[0].type === 'word' ? tokens[0].value.toUpperCase() : '';
  return [
    'CONSTRAINT',
    'PRIMARY',
    'FOREIGN',
    'UNIQUE',
    'CHECK',
    'INDEX',
    'KEY',
    'FULLTEXT',
    'SPATIAL',
    'PERIOD',
    'EXCLUDE',
  ].includes(firstUpper);
}

function consumeCreateTableTrailingOptions(
  cursor: TokenCursor,
  tableName: string,
  diagnostics: ParserDiagnostic[],
): void {
  while (!cursor.eof) {
    const tok = cursor.peek()!;
    const upper = tok.type === 'word' ? tok.value.toUpperCase() : '';

    if (upper === 'PARTITION' || upper === 'INHERITS') {
      diagnostics.push({
        severity: 'warning',
        blocking: true,
        message: `Table clause "${upper}" on "${tableName}" is not modeled in the schema diff.`,
        line: tok.line,
        column: tok.column,
      });
      return;
    }

    if (cursor.matchWords('WITHOUT', 'ROWID') || cursor.matchWord('STRICT')) {
      continue;
    }

    if (cursor.matchWord('ON') || cursor.matchWord('TEXTIMAGE_ON') || cursor.matchWord('FILESTREAM_ON')) {
      if (upper === 'ON' && cursor.matchWord('COMMIT')) {
        cursor.matchWords('PRESERVE', 'ROWS') || cursor.matchWords('DELETE', 'ROWS') || cursor.matchWord('DROP');
      } else {
        readIdentifier(cursor);
      }
      continue;
    }

    if (cursor.matchWord('TABLESPACE')) {
      readIdentifier(cursor);
      continue;
    }

    if (cursor.matchWord('WITH')) {
      if (cursor.isSymbol('(')) {
        const withTokens = readBalancedParenthesizedTokens(cursor);
        if (!withTokens) {
          diagnostics.push({
            severity: 'error',
            message: `Unclosed WITH (...) table option on "${tableName}".`,
            line: tok.line,
            column: tok.column,
          });
          return;
        }
        const rawWith = tokensToRawString(withTokens).toUpperCase();
        if (rawWith.includes('SYSTEM_VERSIONING')) {
          diagnostics.push({
            severity: 'warning',
            blocking: true,
            message: `Table option "SYSTEM_VERSIONING" on "${tableName}" is not modeled in the schema diff.`,
            line: tok.line,
            column: tok.column,
          });
        }
      }
      continue;
    }

    if (
      cursor.matchWords('DEFAULT', 'CHARACTER', 'SET') ||
      cursor.matchWords('CHARACTER', 'SET') ||
      cursor.matchWords('DEFAULT', 'CHARSET') ||
      cursor.matchWords('DEFAULT', 'COLLATE') ||
      ['ENGINE', 'AUTO_INCREMENT', 'CHARSET', 'COLLATE', 'ROW_FORMAT', 'KEY_BLOCK_SIZE', 'STATS_PERSISTENT', 'COMMENT'].includes(upper)
    ) {
      if (
        ['ENGINE', 'AUTO_INCREMENT', 'CHARSET', 'COLLATE', 'ROW_FORMAT', 'KEY_BLOCK_SIZE', 'STATS_PERSISTENT', 'COMMENT'].includes(
          upper,
        )
      ) {
        cursor.next();
      }
      cursor.matchSymbol('=');
      cursor.next();
      continue;
    }

    diagnostics.push({
      severity: 'error',
      message: `Unexpected trailing syntax "${tok.raw}" in CREATE TABLE "${tableName}".`,
      line: tok.line,
      column: tok.column,
    });
    return;
  }
}

function parseCreateTableStatement(
  stmt: SqlToken[],
  diagnostics: ParserDiagnostic[],
): ParsedTable | null {
  const cursor = new TokenCursor(stmt);
  if (!cursor.matchWord('CREATE')) return null;

  cursor.matchWords('OR', 'REPLACE');
  cursor.matchWords('GLOBAL', 'TEMPORARY') ||
    cursor.matchWord('TEMPORARY') ||
    cursor.matchWord('TEMP');

  if (!cursor.matchWord('TABLE')) return null;
  cursor.matchWords('IF', 'NOT', 'EXISTS');

  const target = readQualifiedName(cursor);
  if (!target) {
    diagnostics.push({
      severity: 'error',
      message: 'Expected table name after CREATE TABLE.',
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return null;
  }

  const bodyTokens = readBalancedParenthesizedTokens(cursor);
  if (!bodyTokens) {
    diagnostics.push({
      severity: 'error',
      message: `Expected parenthesized column list for CREATE TABLE "${target.fullName}".`,
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return null;
  }

  consumeCreateTableTrailingOptions(cursor, target.fullName, diagnostics);

  const table: ParsedTable = {
    schema: target.schema,
    name: target.name,
    fullName: target.fullName,
    columns: [],
    foreignKeys: [],
    uniqueConstraints: [],
    checkConstraints: [],
    indexes: [],
  };

  const items = splitTopLevelCommas(bodyTokens);
  for (const item of items) {
    if (item.length === 0) continue;
    if (isTableConstraintStart(item)) {
      if (item[0].type === 'word' && ['PERIOD', 'EXCLUDE'].includes(item[0].value.toUpperCase())) {
        diagnostics.push({
          severity: 'warning',
          blocking: true,
          message: `Unsupported table clause "${item[0].value.toUpperCase()}" in "${table.fullName}".`,
          line: item[0].line,
          column: item[0].column,
        });
        continue;
      }
      parseTableConstraint(item, table, diagnostics);
    } else {
      const col = parseColumnDefinition(item, diagnostics);
      if (col) {
        table.columns.push(col);
        if (col.references) {
          table.foreignKeys.push({
            columns: [col.name],
            referencedSchema: col.references.schema,
            referencedTable: col.references.table,
            referencedColumns: col.references.columns,
            onDelete: col.references.onDelete,
            onUpdate: col.references.onUpdate,
          });
        }
      }
    }
  }

  if (table.columns.length === 0) {
    diagnostics.push({
      severity: 'error',
      message: `CREATE TABLE "${target.fullName}" defines no valid columns.`,
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return null;
  }

  // Reconcile inline PKs vs table-level PK
  const inlinePkCols = table.columns.filter((c) => c.isPrimaryKey).map((c) => c.name);
  if (!table.primaryKey && inlinePkCols.length > 0) {
    table.primaryKey = { columns: inlinePkCols };
  } else if (table.primaryKey) {
    const pkSet = new Set(table.primaryKey.columns.map((c) => c.toLowerCase()));
    for (const col of table.columns) {
      if (pkSet.has(col.name.toLowerCase())) {
        col.isPrimaryKey = true;
        col.nullable = false;
      }
    }
  }

  // Reconcile inline UNIQUE constraints
  for (const col of table.columns) {
    if (!col.isUnique) continue;
    const alreadyPresent = table.uniqueConstraints.some(
      (uq) => uq.columns.length === 1 && uq.columns[0].toLowerCase() === col.name.toLowerCase(),
    );
    if (!alreadyPresent) {
      table.uniqueConstraints.push({
        name: col.uniqueConstraintName,
        columns: [col.name],
      });
    }
  }

  // Reconcile inline CHECK constraints
  for (const col of table.columns) {
    if (!col.checkExpression) continue;
    table.checkConstraints.push({
      name: col.checkConstraintName,
      expression: col.checkExpression,
      columnName: col.name,
    });
  }

  return table;
}

function parseAlterTableStatement(
  stmt: SqlToken[],
  tablesByKey: Map<string, ParsedTable>,
  diagnostics: ParserDiagnostic[],
  unsupportedStatements: string[],
): void {
  const cursor = new TokenCursor(stmt);
  if (!cursor.matchWords('ALTER', 'TABLE')) return;

  cursor.matchWord('ONLY'); // PostgreSQL pg_dump: ALTER TABLE ONLY ...

  const target = readQualifiedName(cursor);
  if (!target) {
    diagnostics.push({
      severity: 'error',
      message: 'Expected table name after ALTER TABLE.',
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return;
  }

  // Harmless PostgreSQL ownership metadata: ALTER TABLE [ONLY] tbl OWNER TO role;
  if (cursor.matchWords('OWNER', 'TO')) {
    return;
  }

  // T-SQL SSMS pattern: ALTER TABLE tbl WITH [NO]CHECK ADD CONSTRAINT ... / CHECK CONSTRAINT ...
  if (cursor.matchWords('WITH', 'CHECK') || cursor.matchWords('WITH', 'NOCHECK')) {
    // Proceed to check ADD or CHECK CONSTRAINT
  }

  // SSMS T-SQL constraint trust check: ALTER TABLE tbl [WITH CHECK|NOCHECK] CHECK|NOCHECK CONSTRAINT ...
  if (cursor.matchWords('CHECK', 'CONSTRAINT') || cursor.matchWords('NOCHECK', 'CONSTRAINT')) {
    return;
  }

  if (cursor.isWord('ADD') && cursor.peek(1) === undefined) {
    diagnostics.push({
      severity: 'error',
      message: `Incomplete ALTER TABLE "${target.fullName}" ADD statement.`,
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return;
  }

  const table =
    tablesByKey.get(target.fullName.toLowerCase()) ??
    tablesByKey.get(target.name.toLowerCase());

  if (!table) {
    diagnostics.push({
      severity: 'warning',
      blocking: true,
      message: `ALTER TABLE "${target.fullName}" references a table not defined in this script.`,
      line: stmt[0].line,
      column: stmt[0].column,
    });
    unsupportedStatements.push(tokensToRawString(stmt));
    return;
  }

  if (cursor.matchWord('ADD')) {
    const restTokens = stmt.slice(cursor.getIndex());
    if (restTokens.length === 0) {
      diagnostics.push({
        severity: 'error',
        message: `Incomplete ALTER TABLE "${target.fullName}" ADD statement.`,
        line: stmt[0].line,
        column: stmt[0].column,
      });
      return;
    }

    const addItems = splitTopLevelCommas(restTokens);
    for (let idx = 0; idx < addItems.length; idx++) {
      const item = [...addItems[idx]];
      if (item.length === 0) continue;
      if (idx > 0 && item[0].type === 'word' && item[0].value.toUpperCase() === 'ADD') {
        item.shift();
        if (item.length === 0) continue;
      }

      if (isTableConstraintStart(item)) {
        if (item[0].type === 'word' && ['PERIOD', 'EXCLUDE'].includes(item[0].value.toUpperCase())) {
          diagnostics.push({
            severity: 'warning',
            blocking: true,
            message: `Unsupported table constraint "${item[0].value.toUpperCase()}" in ALTER TABLE "${table.fullName}".`,
            line: item[0].line,
            column: item[0].column,
          });
          unsupportedStatements.push(tokensToRawString(stmt));
          continue;
        }
        parseTableConstraint(item, table, diagnostics);
        if (table.primaryKey) {
          const pkSet = new Set(table.primaryKey.columns.map((c) => c.toLowerCase()));
          for (const col of table.columns) {
            if (pkSet.has(col.name.toLowerCase())) {
              col.isPrimaryKey = true;
              col.nullable = false;
            }
          }
        }
        continue;
      }

      if (item[0].type === 'word' && item[0].value.toUpperCase() === 'COLUMN') {
        item.shift();
      }
      const col = parseColumnDefinition(item, diagnostics);
      if (col) {
        table.columns.push(col);
        if (col.isUnique) {
          table.uniqueConstraints.push({ name: col.uniqueConstraintName, columns: [col.name] });
        }
        if (col.checkExpression) {
          table.checkConstraints.push({
            name: col.checkConstraintName,
            expression: col.checkExpression,
            columnName: col.name,
          });
        }
        if (col.references) {
          table.foreignKeys.push({
            columns: [col.name],
            referencedSchema: col.references.schema,
            referencedTable: col.references.table,
            referencedColumns: col.references.columns,
            onDelete: col.references.onDelete,
            onUpdate: col.references.onUpdate,
          });
        }
      }
    }
    return;
  }

  const nextTok = cursor.peek() ?? stmt[0];
  const rawStmt = tokensToRawString(stmt);
  unsupportedStatements.push(rawStmt);
  diagnostics.push({
    severity: 'warning',
    blocking: true,
    message: `ALTER TABLE "${target.fullName}" action "${nextTok.raw}" is not supported in DDL model extraction.`,
    line: nextTok.line,
    column: nextTok.column,
    statement: rawStmt,
  });
}

function parseCreateIndexStatement(
  stmt: SqlToken[],
  tablesByKey: Map<string, ParsedTable>,
  diagnostics: ParserDiagnostic[],
): void {
  const cursor = new TokenCursor(stmt);
  if (!cursor.matchWord('CREATE')) return;

  const unique = cursor.matchWord('UNIQUE');
  let clustered: boolean | undefined;
  if (cursor.matchWord('CLUSTERED')) clustered = true;
  else if (cursor.matchWord('NONCLUSTERED')) clustered = false;

  if (!cursor.matchWord('INDEX')) return;
  cursor.matchWord('CONCURRENTLY');
  cursor.matchWords('IF', 'NOT', 'EXISTS');

  const idxName = readIdentifier(cursor);
  if (!idxName || !cursor.matchWord('ON')) {
    diagnostics.push({
      severity: 'error',
      message: 'Incomplete CREATE INDEX statement: expected index name and ON <table>.',
      line: stmt[0].line,
      column: stmt[0].column,
      statement: tokensToRawString(stmt),
    });
    return;
  }

  const target = readQualifiedName(cursor);
  let method: string | undefined;
  if (cursor.matchWord('USING')) {
    method = readIdentifier(cursor) ?? undefined;
  }

  const colsTok = readBalancedParenthesizedTokens(cursor);
  if (!target || !colsTok) {
    diagnostics.push({
      severity: 'error',
      message: `Incomplete CREATE INDEX "${idxName}": expected target table and parenthesized column list.`,
      line: stmt[0].line,
      column: stmt[0].column,
      statement: tokensToRawString(stmt),
    });
    return;
  }

  const parsedCols = parseIndexColumnList(colsTok);
  if (parsedCols.columns.length === 0) {
    diagnostics.push({
      severity: 'error',
      message: `CREATE INDEX "${idxName}" specifies no columns.`,
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return;
  }

  let includeColumns: string[] | undefined;
  let whereClause: string | undefined;

  while (!cursor.eof) {
    if (cursor.matchWord('USING')) {
      method = readIdentifier(cursor) ?? method;
      continue;
    }
    if (cursor.matchWord('INCLUDE')) {
      const incTok = readBalancedParenthesizedTokens(cursor);
      if (!incTok) {
        diagnostics.push({
          severity: 'error',
          message: `Unclosed INCLUDE (...) clause on index "${idxName}".`,
          line: stmt[0].line,
          column: stmt[0].column,
        });
        return;
      }
      includeColumns = parseColumnList(incTok);
      continue;
    }
    if (cursor.matchWord('WHERE')) {
      const whereTokens: SqlToken[] = [];
      while (!cursor.eof) {
        const t = cursor.peek()!;
        if (
          t.type === 'word' &&
          ['WITH', 'ON', 'TABLESPACE', 'ALGORITHM', 'LOCK'].includes(t.value.toUpperCase())
        ) {
          break;
        }
        if (t.type === 'symbol' && t.value === '(') {
          const parenGroup = readBalancedParenthesizedTokens(cursor);
          if (!parenGroup) {
            diagnostics.push({
              severity: 'error',
              message: `Unclosed parenthesis in WHERE clause of index "${idxName}".`,
              line: t.line,
              column: t.column,
            });
            return;
          }
          whereTokens.push(
            { type: 'symbol', value: '(', raw: '(', line: t.line, column: t.column },
            ...parenGroup,
            { type: 'symbol', value: ')', raw: ')', line: t.line, column: t.column },
          );
          continue;
        }
        whereTokens.push(cursor.next()!);
      }
      whereClause = tokensToRawString(whereTokens) || undefined;
      continue;
    }
    if (cursor.matchWord('WITH')) {
      if (cursor.isSymbol('(')) readBalancedParenthesizedTokens(cursor);
      continue;
    }
    if (cursor.matchWord('ON') || cursor.matchWord('TABLESPACE')) {
      readIdentifier(cursor);
      continue;
    }
    if (cursor.matchWord('COMMENT') || cursor.matchWord('ALGORITHM') || cursor.matchWord('LOCK')) {
      cursor.matchSymbol('=');
      cursor.next();
      continue;
    }
    const extra = cursor.peek()!;
    diagnostics.push({
      severity: 'warning',
      message: `Unrecognized clause "${extra.raw}" on index "${idxName}".`,
      line: extra.line,
      column: extra.column,
    });
    break;
  }

  const table =
    tablesByKey.get(target.fullName.toLowerCase()) ??
    tablesByKey.get(target.name.toLowerCase());

  if (!table) {
    diagnostics.push({
      severity: 'warning',
      blocking: true,
      message: `Index "${idxName}" targets table "${target.fullName}" which is not in this DDL.`,
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return;
  }

  const indexObj: ParsedIndex = {
    name: idxName,
    columns: parsedCols.columns,
    unique,
    clustered,
  };
  if (method) indexObj.method = method;
  if (includeColumns && includeColumns.length > 0) indexObj.includeColumns = includeColumns;
  if (whereClause) indexObj.whereClause = whereClause;
  if (parsedCols.columnSpecs) indexObj.columnSpecs = parsedCols.columnSpecs;

  table.indexes.push(indexObj);
}

function isHarmlessSessionStatement(stmt: SqlToken[]): boolean {
  if (stmt.length === 0) return true;
  const first = stmt[0].type === 'word' ? stmt[0].value.toUpperCase() : '';
  const second = stmt[1]?.type === 'word' ? stmt[1].value.toUpperCase() : '';

  if (['SET', 'USE', 'PRAGMA', 'PRINT', 'COMMIT', 'UNLOCK'].includes(first)) {
    return true;
  }
  if (first === 'BEGIN' && (stmt.length === 1 || second === 'TRANSACTION' || second === 'WORK')) {
    return true;
  }
  if (first === 'START' && second === 'TRANSACTION') {
    return true;
  }
  if (first === 'END' && (stmt.length === 1 || second === 'TRANSACTION' || second === 'WORK')) {
    return true;
  }
  if (first === 'LOCK' && second === 'TABLES') {
    return true;
  }
  if (first === 'COMMENT' && second === 'ON') {
    return true;
  }
  if (first === 'SELECT') {
    const raw = tokensToRawString(stmt).toLowerCase();
    if (raw.includes('pg_catalog.set_config')) return true;
  }
  return false;
}

/**
 * Parses SQL DDL statements into a structured schema model with line/column diagnostics
 * and explicit reporting for unsupported statements.
 */
export function parseSqlDdl(
  sql: string,
  dialect: SqlParserDialect = 'auto',
): ParsedSchemaResult {
  const tables: ParsedTable[] = [];
  const tablesByKey = new Map<string, ParsedTable>();
  const diagnostics: ParserDiagnostic[] = [];
  const unsupportedStatements: string[] = [];

  if (!sql || !sql.trim()) {
    return { dialect, tables, diagnostics, unsupportedStatements };
  }

  const { tokens, diagnostics: lexDiagnostics } = tokenizeSqlWithDiagnostics(sql);
  diagnostics.push(...lexDiagnostics);
  const statements = splitStatements(tokens, diagnostics);

  for (const stmt of statements) {
    if (stmt.length === 0) continue;
    const cursor = new TokenCursor(stmt);

    if (cursor.isWord('CREATE')) {
      const saved = cursor.getIndex();
      cursor.next(); // CREATE
      cursor.matchWords('OR', 'REPLACE');
      cursor.matchWords('GLOBAL', 'TEMPORARY') ||
        cursor.matchWord('TEMPORARY') ||
        cursor.matchWord('TEMP');

      if (cursor.isWord('TABLE')) {
        cursor.setIndex(saved);
        const table = parseCreateTableStatement(stmt, diagnostics);
        if (table) {
          const fullKey = table.fullName.toLowerCase();
          if (tablesByKey.has(fullKey)) {
            diagnostics.push({
              severity: 'error',
              message: `Duplicate CREATE TABLE definition for "${table.fullName}".`,
              line: stmt[0].line,
              column: stmt[0].column,
            });
          } else {
            tables.push(table);
            tablesByKey.set(fullKey, table);
            if (!tablesByKey.has(table.name.toLowerCase())) {
              tablesByKey.set(table.name.toLowerCase(), table);
            }
          }
        }
        continue;
      }

      cursor.setIndex(saved);
      cursor.next(); // CREATE
      cursor.matchWord('UNIQUE');
      cursor.matchWord('CLUSTERED') || cursor.matchWord('NONCLUSTERED');
      if (cursor.isWord('INDEX')) {
        cursor.setIndex(saved);
        parseCreateIndexStatement(stmt, tablesByKey, diagnostics);
        continue;
      }
    }

    if (cursor.isWord('ALTER') && cursor.isWord('TABLE', 1)) {
      parseAlterTableStatement(stmt, tablesByKey, diagnostics, unsupportedStatements);
      continue;
    }

    if (isHarmlessSessionStatement(stmt)) {
      continue;
    }

    const rawStmt = tokensToRawString(stmt);
    unsupportedStatements.push(rawStmt);
    diagnostics.push({
      severity: 'warning',
      blocking: true,
      message: `Unsupported SQL statement ignored by DDL parser: "${rawStmt.slice(0, 60)}${rawStmt.length > 60 ? '...' : ''}".`,
      line: stmt[0].line,
      column: stmt[0].column,
      statement: rawStmt,
    });
  }

  return { dialect, tables, diagnostics, unsupportedStatements };
}

