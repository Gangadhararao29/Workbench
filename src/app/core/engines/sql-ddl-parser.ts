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

export interface ParsedIndex {
  name: string;
  columns: string[];
  unique: boolean;
  clustered?: boolean;
}

export interface ParsedTable {
  schema?: string;
  name: string;
  fullName: string;
  columns: ParsedColumn[];
  primaryKey?: ParsedPrimaryKey;
  foreignKeys: ParsedForeignKey[];
  uniqueConstraints: ParsedUniqueConstraint[];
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
function splitStatements(tokens: SqlToken[]): SqlToken[][] {
  const statements: SqlToken[][] = [];
  let current: SqlToken[] = [];
  let parenDepth = 0;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'symbol' && tok.value === '(') parenDepth++;
    else if (tok.type === 'symbol' && tok.value === ')' && parenDepth > 0) parenDepth--;

    if (parenDepth === 0 && tok.type === 'symbol' && tok.value === ';') {
      if (current.length > 0) {
        statements.push(current);
        current = [];
      }
      continue;
    }

    // Handle standalone T-SQL GO separator at statement boundary
    if (
      parenDepth === 0 &&
      current.length === 0 &&
      tok.type === 'word' &&
      tok.value.toUpperCase() === 'GO'
    ) {
      continue;
    }
    if (
      parenDepth === 0 &&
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

function parseDataType(cursor: TokenCursor): {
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
    const argTokens = readBalancedParenthesizedTokens(cursor);
    if (argTokens) {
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

  // Handle MySQL UNSIGNED / ZEROFILL
  const suffixParts: string[] = [];
  if (cursor.matchWord('UNSIGNED')) suffixParts.push('UNSIGNED');
  if (cursor.matchWord('ZEROFILL')) suffixParts.push('ZEROFILL');

  // Handle PostgreSQL array syntax `text[]`
  let arraySuffix = '';
  if (cursor.isSymbol('[') && cursor.peek(1)?.value === ']') {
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

function readDefaultExpression(cursor: TokenCursor): string | undefined {
  if (cursor.isSymbol('(')) {
    const inner = readBalancedParenthesizedTokens(cursor);
    return inner ? `(${tokensToRawString(inner)})` : undefined;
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
      const args = readBalancedParenthesizedTokens(cursor);
      if (args) {
        exprTokens.push(
          { type: 'symbol', value: '(', raw: '(', line: tok.line, column: tok.column },
          ...args,
          { type: 'symbol', value: ')', raw: ')', line: tok.line, column: tok.column },
        );
      }
    }
    // Check for Postgres type cast e.g. 'active'::text
    if (cursor.isSymbol('::')) {
      exprTokens.push(cursor.next()!);
      if (cursor.peek()) exprTokens.push(cursor.next()!);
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

  const typeInfo = parseDataType(cursor);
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

  const baseUpper = typeInfo.baseType.toUpperCase();
  let isIdentity =
    baseUpper === 'SERIAL' ||
    baseUpper === 'BIGSERIAL' ||
    baseUpper === 'SMALLSERIAL';
  let isPrimaryKey = false;
  let isUnique = false;
  let nullable = true;
  let explicitNullability = false;
  let defaultValue: string | undefined;
  let checkExpression: string | undefined;
  let references: ParsedColumn['references'];

  while (!cursor.eof) {
    if (cursor.matchWords('CONSTRAINT')) {
      readIdentifier(cursor); // optional inline constraint name
      continue;
    }

    if (cursor.matchWords('NOT', 'NULL')) {
      nullable = false;
      explicitNullability = true;
      continue;
    }

    if (cursor.matchWord('NULL')) {
      nullable = true;
      explicitNullability = true;
      continue;
    }

    if (cursor.matchWords('PRIMARY', 'KEY')) {
      isPrimaryKey = true;
      if (!explicitNullability) nullable = false;
      cursor.matchWord('CLUSTERED') || cursor.matchWord('NONCLUSTERED');
      cursor.matchWord('AUTOINCREMENT');
      continue;
    }

    if (cursor.matchWord('UNIQUE')) {
      isUnique = true;
      cursor.matchWord('CLUSTERED') || cursor.matchWord('NONCLUSTERED');
      continue;
    }

    if (cursor.matchWord('IDENTITY')) {
      isIdentity = true;
      if (cursor.isSymbol('(')) {
        readBalancedParenthesizedTokens(cursor);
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
        readBalancedParenthesizedTokens(cursor);
      }
      continue;
    }

    if (cursor.matchWords('GENERATED', 'ALWAYS', 'AS') || cursor.matchWords('AS')) {
      const tok = cursor.peek()!;
      if (cursor.isSymbol('(')) {
        const expr = readBalancedParenthesizedTokens(cursor);
        diagnostics.push({
          severity: 'warning',
          message: `Computed/generated column expression for "${name}" (${expr ? tokensToRawString(expr) : '...'}) is parsed as metadata only.`,
          line: tok?.line ?? tokens[0].line,
          column: tok?.column ?? tokens[0].column,
        });
        cursor.matchWord('STORED') || cursor.matchWord('VIRTUAL') || cursor.matchWord('PERSISTED');
        continue;
      }
    }

    if (cursor.matchWord('DEFAULT')) {
      defaultValue = readDefaultExpression(cursor);
      continue;
    }

    if (cursor.matchWord('CHECK')) {
      const expr = readBalancedParenthesizedTokens(cursor);
      if (expr) checkExpression = tokensToRawString(expr);
      continue;
    }

    if (cursor.matchWord('REFERENCES')) {
      const target = readQualifiedName(cursor);
      let refCols: string[] = [];
      if (cursor.isSymbol('(')) {
        const colsTokens = readBalancedParenthesizedTokens(cursor);
        if (colsTokens) refCols = parseColumnList(colsTokens);
      }
      const actions = readReferentialActions(cursor);
      if (target) {
        references = {
          schema: target.schema,
          table: target.name,
          columns: refCols,
          onDelete: actions.onDelete,
          onUpdate: actions.onUpdate,
        };
      }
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
      readDefaultExpression(cursor);
      continue;
    }

    if (cursor.matchWord('WITH')) {
      if (cursor.isSymbol('(')) readBalancedParenthesizedTokens(cursor);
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
    references,
  };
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
  }

  if (cursor.matchWords('PRIMARY', 'KEY')) {
    let clustered: boolean | undefined;
    if (cursor.matchWord('CLUSTERED')) clustered = true;
    else if (cursor.matchWord('NONCLUSTERED')) clustered = false;

    const colsTok = readBalancedParenthesizedTokens(cursor);
    const columns = colsTok ? parseColumnList(colsTok) : [];
    if (columns.length > 0) {
      table.primaryKey = { name: constraintName, columns, clustered };
      return true;
    }
    return false;
  }

  if (cursor.matchWords('FOREIGN', 'KEY')) {
    const colsTok = readBalancedParenthesizedTokens(cursor);
    const columns = colsTok ? parseColumnList(colsTok) : [];
    if (cursor.matchWord('REFERENCES')) {
      const refTarget = readQualifiedName(cursor);
      const refColsTok = readBalancedParenthesizedTokens(cursor);
      const referencedColumns = refColsTok ? parseColumnList(refColsTok) : [];
      const actions = readReferentialActions(cursor);
      if (refTarget && columns.length > 0) {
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
      severity: 'warning',
      message: `Incomplete FOREIGN KEY constraint in table "${table.fullName}".`,
      line: tokens[0].line,
      column: tokens[0].column,
    });
    return true;
  }

  if (cursor.matchWord('UNIQUE')) {
    cursor.matchWord('KEY') || cursor.matchWord('INDEX');
    cursor.matchWord('CLUSTERED') || cursor.matchWord('NONCLUSTERED');
    if (!cursor.isSymbol('(')) {
      const idxName = readIdentifier(cursor);
      if (idxName && !constraintName) constraintName = idxName;
    }
    const colsTok = readBalancedParenthesizedTokens(cursor);
    const columns = colsTok ? parseColumnList(colsTok) : [];
    if (columns.length > 0) {
      table.uniqueConstraints.push({ name: constraintName, columns });
    }
    return true;
  }

  if (cursor.matchWord('CHECK')) {
    readBalancedParenthesizedTokens(cursor);
    return true;
  }

  if (cursor.matchWord('INDEX') || cursor.matchWord('KEY')) {
    const idxName = !cursor.isSymbol('(') ? readIdentifier(cursor) ?? 'idx' : 'idx';
    const colsTok = readBalancedParenthesizedTokens(cursor);
    const columns = colsTok ? parseColumnList(colsTok) : [];
    if (columns.length > 0) {
      table.indexes.push({ name: idxName, columns, unique: false });
    }
    return true;
  }

  if (constraintName) {
    diagnostics.push({
      severity: 'warning',
      message: `Unsupported table constraint "${constraintName}" in table "${table.fullName}".`,
      line: tokens[0].line,
      column: tokens[0].column,
    });
    return true;
  }

  return false;
}

function isTableConstraintStart(tokens: SqlToken[]): boolean {
  if (tokens.length === 0) return false;
  const firstUpper = tokens[0].type === 'word' ? tokens[0].value.toUpperCase() : '';
  if (['CONSTRAINT', 'PRIMARY', 'FOREIGN', 'UNIQUE', 'CHECK', 'INDEX', 'KEY', 'PERIOD', 'EXCLUDE'].includes(firstUpper)) {
    return true;
  }
  return false;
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

  // Flag unsupported trailing table clauses like PARTITION BY or INHERITS
  while (!cursor.eof) {
    const tok = cursor.peek()!;
    if (tok.type === 'word' && ['PARTITION', 'INHERITS'].includes(tok.value.toUpperCase())) {
      diagnostics.push({
        severity: 'warning',
        message: `Table clause "${tok.value.toUpperCase()}" on "${target.fullName}" is not modeled in the schema diff.`,
        line: tok.line,
        column: tok.column,
      });
      break;
    }
    cursor.next();
  }

  const table: ParsedTable = {
    schema: target.schema,
    name: target.name,
    fullName: target.fullName,
    columns: [],
    foreignKeys: [],
    uniqueConstraints: [],
    indexes: [],
  };

  const items = splitTopLevelCommas(bodyTokens);
  for (const item of items) {
    if (item.length === 0) continue;
    if (isTableConstraintStart(item)) {
      if (item[0].type === 'word' && ['PERIOD', 'EXCLUDE'].includes(item[0].value.toUpperCase())) {
        diagnostics.push({
          severity: 'warning',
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

  return table;
}

function parseAlterTableStatement(
  stmt: SqlToken[],
  tablesByKey: Map<string, ParsedTable>,
  diagnostics: ParserDiagnostic[],
): void {
  const cursor = new TokenCursor(stmt);
  if (!cursor.matchWords('ALTER', 'TABLE')) return;

  const target = readQualifiedName(cursor);
  if (!target) return;

  const table =
    tablesByKey.get(target.fullName.toLowerCase()) ??
    tablesByKey.get(target.name.toLowerCase());

  if (!table) {
    diagnostics.push({
      severity: 'warning',
      message: `ALTER TABLE "${target.fullName}" references a table not defined in this script.`,
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return;
  }

  if (cursor.matchWord('ADD')) {
    const restTokens = stmt.slice(cursor.getIndex());
    if (restTokens.length === 0) return;

    if (isTableConstraintStart(restTokens)) {
      parseTableConstraint(restTokens, table, diagnostics);
      if (table.primaryKey) {
        const pkSet = new Set(table.primaryKey.columns.map((c) => c.toLowerCase()));
        for (const col of table.columns) {
          if (pkSet.has(col.name.toLowerCase())) {
            col.isPrimaryKey = true;
            col.nullable = false;
          }
        }
      }
      return;
    }

    if (restTokens[0].type === 'word' && restTokens[0].value.toUpperCase() === 'COLUMN') {
      restTokens.shift();
    }
    const col = parseColumnDefinition(restTokens, diagnostics);
    if (col) {
      table.columns.push(col);
    }
    return;
  }

  const nextTok = cursor.peek() ?? stmt[0];
  diagnostics.push({
    severity: 'warning',
    message: `ALTER TABLE "${target.fullName}" action "${nextTok.raw}" is not supported in DDL model extraction.`,
    line: nextTok.line,
    column: nextTok.column,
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
  cursor.matchWords('IF', 'NOT', 'EXISTS');

  const idxName = readIdentifier(cursor);
  if (!idxName || !cursor.matchWord('ON')) return;

  const target = readQualifiedName(cursor);
  const colsTok = readBalancedParenthesizedTokens(cursor);
  if (!target || !colsTok) return;

  const table =
    tablesByKey.get(target.fullName.toLowerCase()) ??
    tablesByKey.get(target.name.toLowerCase());

  if (!table) {
    diagnostics.push({
      severity: 'warning',
      message: `Index "${idxName}" targets table "${target.fullName}" which is not in this DDL.`,
      line: stmt[0].line,
      column: stmt[0].column,
    });
    return;
  }

  table.indexes.push({
    name: idxName,
    columns: parseColumnList(colsTok),
    unique,
    clustered,
  });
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
  const statements = splitStatements(tokens);

  for (const stmt of statements) {
    if (stmt.length === 0) continue;
    const cursor = new TokenCursor(stmt);

    if (cursor.isWord('CREATE')) {
      // Check CREATE TABLE vs CREATE [UNIQUE] INDEX vs unsupported CREATE ...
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
          tables.push(table);
          tablesByKey.set(table.fullName.toLowerCase(), table);
          if (!tablesByKey.has(table.name.toLowerCase())) {
            tablesByKey.set(table.name.toLowerCase(), table);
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
      parseAlterTableStatement(stmt, tablesByKey, diagnostics);
      continue;
    }

    // Ignore harmless T-SQL session/batch preamble keywords without noise? Flag clearly as unsupported DDL
    const rawStmt = tokensToRawString(stmt);
    unsupportedStatements.push(rawStmt);
    diagnostics.push({
      severity: 'warning',
      message: `Unsupported SQL statement ignored by DDL parser: "${rawStmt.slice(0, 60)}${rawStmt.length > 60 ? '...' : ''}".`,
      line: stmt[0].line,
      column: stmt[0].column,
      statement: rawStmt,
    });
  }

  return { dialect, tables, diagnostics, unsupportedStatements };
}

