import { Component, Injector, Input, OnDestroy, OnInit, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal } from '../../../shared/browser-utils';
import { formatSqlByMode } from '../../../core/engines/sql-formatter-engine';
import { parseSqlDdl, type ParserDiagnostic } from '../../../core/engines/sql-ddl-parser';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

export interface SqlColumn {
  name: string;
  type: string;
  fullType: string;
  nullable: boolean;
  isPrimaryKey: boolean;
  isIdentity: boolean;
  defaultValue?: string;
  sampleValue?: string;
  originalSampleValue?: string; // pristine value from parse, used by Reset Defaults
  selectedInSelect: boolean;
  selectedInInsert: boolean;
  selectedInUpdate: boolean;
  isWhereKey: boolean;
}

export type SqlDialect = 'tsql' | 'postgres' | 'mysql' | 'sqlite';
export type GuardCondition = 'none' | 'if_not_exists' | 'if_exists_else' | 'merge';
export type OutputTab = 'select' | 'insert' | 'update' | 'delete' | 'upsert';
export type OutputFormat = 'formatted' | 'compact' | 'minified';

@Component({
  selector: 'app-sql-generator',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    CodeEditor,
  ],
  templateUrl: './sql-generator.html',
  styleUrls: ['./sql-generator.css'],
})
export class SqlGenerator implements OnInit, OnDestroy {
  @Input({ required: true }) instanceId!: string;
  private toolState: ToolState | null = null;

  // Mode and Inputs
  activeInputTab = signal<'ddl' | 'ssms'>('ddl');
  ddlInput = signal<string>('');
  ssmsInput = signal<string>('');

  // Table Schema State
  tableName = signal<string>('');
  tableSchema = signal<string>('dbo');
  columns = signal<SqlColumn[]>([]);
  ddlDiagnostics = signal<ParserDiagnostic[]>([]);

  // Generation Options
  dialect = signal<SqlDialect>('tsql');
  declareVarsAtTop = signal<boolean>(true);
  guardCondition = signal<GuardCondition>('none');
  includeNolock = signal<boolean>(false);
  includePagination = signal<boolean>(false);
  pageSize = signal<number>(20);
  offsetValue = signal<number>(0);
  includeOrderBy = signal<boolean>(true);
  useSquareBrackets = signal<boolean>(true);
  softDeleteColumn = signal<string>('IsActive');
  enableSoftDelete = signal<boolean>(false);

  // Output Config
  activeOutputTab = signal<OutputTab>('select');
  outputFormat = signal<OutputFormat>('formatted');
  copied = signal<boolean>(false);

  // Debounce timer handle for DDL parsing
  private _parseTimer: ReturnType<typeof setTimeout> | null = null;

  // Header Bulk Checkbox Reactive States
  allSelectedInSelect = computed(
    () => this.columns().length > 0 && this.columns().every((c) => c.selectedInSelect),
  );
  allSelectedInInsert = computed(
    () => this.columns().length > 0 && this.columns().every((c) => c.selectedInInsert),
  );
  allSelectedInUpdate = computed(
    () => this.columns().length > 0 && this.columns().every((c) => c.selectedInUpdate),
  );
  allSelectedInWhere = computed(
    () => this.columns().length > 0 && this.columns().every((c) => c.isWhereKey),
  );

  constructor(private instanceService: InstanceService, private injector: Injector) {}

  ngOnInit() {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'sql-generator');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
    if (this.columns().length === 0) {
      if (this.activeInputTab() === 'ssms' && this.ssmsInput().trim()) {
        this.onSsmsInputChange(this.ssmsInput());
      } else if (this.ddlInput().trim()) {
        this.parseDdl();
      }
    }
  }

  ngOnDestroy(): void {
    if (this._parseTimer) {
      clearTimeout(this._parseTimer);
      this._parseTimer = null;
    }
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        activeInputTab: this.activeInputTab(),
        ddlInput: this.ddlInput(),
        ssmsInput: this.ssmsInput(),
        tableName: this.tableName(),
        tableSchema: this.tableSchema(),
        columns: this.columns(),
      },
      output: { document: this.generatedSql() },
      options: {
        dialect: this.dialect(),
        declareVarsAtTop: this.declareVarsAtTop(),
        guardCondition: this.guardCondition(),
        includeNolock: this.includeNolock(),
        includePagination: this.includePagination(),
        pageSize: this.pageSize(),
        offsetValue: this.offsetValue(),
        includeOrderBy: this.includeOrderBy(),
        useSquareBrackets: this.useSquareBrackets(),
        softDeleteColumn: this.softDeleteColumn(),
        enableSoftDelete: this.enableSoftDelete(),
        activeOutputTab: this.activeOutputTab(),
        outputFormat: this.outputFormat(),
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.activeInputTab.set(state.input['activeInputTab']);
    this.ddlInput.set(state.input['ddlInput']);
    this.ssmsInput.set(state.input['ssmsInput']);
    this.tableName.set(state.input['tableName']);
    this.tableSchema.set(state.input['tableSchema']);
    this.columns.set(Array.isArray(state.input['columns']) ? state.input['columns'] : []);
    this.dialect.set(state.options['dialect']);
    this.declareVarsAtTop.set(state.options['declareVarsAtTop']);
    this.guardCondition.set(state.options['guardCondition']);
    this.includeNolock.set(state.options['includeNolock']);
    this.includePagination.set(state.options['includePagination']);
    const pageSize = Number(state.options['pageSize']);
    this.pageSize.set(Number.isFinite(pageSize) && pageSize >= 1 ? Math.floor(pageSize) : 20);
    const offset = Number(state.options['offsetValue']);
    this.offsetValue.set(Number.isFinite(offset) && offset >= 0 ? Math.floor(offset) : 0);
    this.includeOrderBy.set(state.options['includeOrderBy']);
    this.useSquareBrackets.set(state.options['useSquareBrackets']);
    this.softDeleteColumn.set(state.options['softDeleteColumn']);
    this.enableSoftDelete.set(state.options['enableSoftDelete']);
    const savedTab = state.options['activeOutputTab'] as string;
    this.activeOutputTab.set(
      savedTab === 'select' || savedTab === 'insert' || savedTab === 'update' || savedTab === 'delete' || savedTab === 'upsert'
        ? savedTab
        : 'insert',
    );
    this.outputFormat.set(state.options['outputFormat']);
  }

  // Set active tabs
  setInputTab(tab: 'ddl' | 'ssms') {
    this.activeInputTab.set(tab);
    // Re-sync the column matrix from whichever input the user is switching to,
    // so SELECT/INSERT/UPDATE/etc. reflect @param (DDL) vs real values (SSMS).
    if (tab === 'ddl') {
      this.parseDdl();
    } else {
      this.onSsmsInputChange(this.ssmsInput());
    }
  }

  setOutputTab(tab: OutputTab) {
    this.activeOutputTab.set(tab);
  }

  setDialect(dial: SqlDialect) {
    this.dialect.set(dial);
  }

  setOutputFormat(fmt: OutputFormat) {
    this.outputFormat.set(fmt);
  }

  // ==========================================
  // PARSER: DDL CREATE TABLE
  // ==========================================

  /** Debounced version: waits 150ms after last keystroke before parsing */
  parseDdlDebounced() {
    if (this._parseTimer) clearTimeout(this._parseTimer);
    this._parseTimer = setTimeout(() => {
      this._parseTimer = null;
      this.parseDdl();
    }, 150);
  }

  parseDdl() {
    const ddl = this.ddlInput().trim();
    if (!ddl) {
      this.ddlDiagnostics.set([]);
      this.columns.set([]);
      this.tableName.set('');
      this.tableSchema.set('dbo');
      return;
    }

    const hasCreateTable = /\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMPORARY\s+|TEMP\s+|GLOBAL\s+TEMPORARY\s+)?TABLE\b/i.test(
      ddl,
    );
    const normalizedSql = hasCreateTable ? ddl : `CREATE TABLE dbo.TableName (\n${ddl}\n);`;
    const parsed = parseSqlDdl(normalizedSql, this.dialect());
    this.ddlDiagnostics.set(parsed.diagnostics);

    const table = parsed.tables[0];
    if (!table) {
      this.columns.set([]);
      this.tableName.set('');
      this.tableSchema.set('dbo');
      return;
    }

    this.tableSchema.set(table.schema || 'dbo');
    this.tableName.set(table.name || 'TableName');

    const parsedCols: SqlColumn[] = table.columns.map((col) => {
      const fullType = col.fullType;
      const baseType = col.baseType.toUpperCase();
      let defaultValue = col.defaultValue;
      if (defaultValue && defaultValue.startsWith('(') && defaultValue.endsWith(')')) {
        defaultValue = defaultValue.slice(1, -1).trim();
      }
      if (defaultValue === '') defaultValue = undefined;

      const sampleVal = this.generateSampleValue(col.name, baseType, defaultValue);
      return {
        name: col.name,
        type: baseType,
        fullType,
        nullable: col.nullable,
        isPrimaryKey: col.isPrimaryKey,
        isIdentity: col.isIdentity,
        defaultValue,
        sampleValue: sampleVal,
        originalSampleValue: sampleVal,
        selectedInSelect: true,
        selectedInInsert: !col.isIdentity,
        selectedInUpdate: !col.isIdentity && !col.isPrimaryKey,
        isWhereKey: col.isPrimaryKey,
      };
    });

    // If no PK detected, mark first Id-like column or first column as WHERE key
    if (parsedCols.length > 0 && !parsedCols.some((c) => c.isWhereKey)) {
      const idCol = parsedCols.find((c) => /^id$|_id$/i.test(c.name)) || parsedCols[0];
      idCol.isWhereKey = true;
    }

    this.columns.set(parsedCols);
  }

  /** Strips surrounding SQL parentheses and quotes from a column default definition. */
  cleanDefaultValue(def?: string): string {
    if (!def) return '';
    let val = def.trim();
    while (val.startsWith('(') && val.endsWith(')') && this.isBalancedParens(val.slice(1, -1))) {
      val = val.slice(1, -1).trim();
    }
    if (/^N?'.*'$/i.test(val)) {
      val = val.replace(/^N?'|'$/gi, '').replace(/''/g, "'");
    }
    return val;
  }

  private isBalancedParens(s: string): boolean {
    let d = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') d++;
      else if (s[i] === ')') {
        d--;
        if (d < 0) return false;
      }
    }
    return d === 0;
  }

  private generateSampleValue(colName: string, type: string, def?: string): string {
    const lowerName = colName.toLowerCase();
    const lowerType = type.toLowerCase();

    if (def) {
      const clean = this.cleanDefaultValue(def);
      if (clean) {
        const upper = clean.toUpperCase();
        if (
          upper.includes('GETDATE') ||
          upper.includes('GETUTCDATE') ||
          upper.includes('CURRENT_TIMESTAMP') ||
          upper.includes('NOW()')
        ) {
          return '2026-08-28 12:00:00';
        }
        if (
          upper.includes('NEWID') ||
          upper.includes('UUID') ||
          upper.includes('GEN_RANDOM_UUID')
        ) {
          return 'A0E0B998-3E2A-4B6A-B6FD-89A82D201A94';
        }
        // If not a complex function call, return the parsed default value
        if (!clean.includes('(')) {
          return clean;
        }
      }
    }

    if (lowerName.includes('email')) return 'john.doe@example.com';
    if (lowerName.includes('username') || lowerName.includes('user_name')) return 'john_doe';
    if (lowerName.includes('firstname') || lowerName.includes('first_name')) return 'John';
    if (lowerName.includes('lastname') || lowerName.includes('last_name')) return 'Doe';
    if (lowerName.includes('phone')) return '+1-555-0199';
    if (lowerName.includes('role')) return 'Admin';
    if (lowerName.includes('status')) return 'Active';
    if (lowerName.includes('amount') || lowerName.includes('price') || lowerName.includes('total'))
      return '99.99';
    if (lowerName.includes('tax') || lowerName.includes('discount')) return '5.00';
    if (lowerName.includes('currency')) return 'USD';
    if (
      lowerName.includes('is') ||
      lowerName.includes('has') ||
      lowerType === 'bit' ||
      lowerType === 'bool' ||
      lowerType === 'boolean'
    )
      return '1';
    if (
      lowerType.includes('int') ||
      lowerType === 'bigint' ||
      lowerType === 'smallint' ||
      lowerType === 'tinyint'
    )
      return '1';
    if (
      lowerType.includes('decimal') ||
      lowerType.includes('numeric') ||
      lowerType.includes('money') ||
      lowerType.includes('float') ||
      lowerType.includes('double')
    )
      return '100.00';
    if (lowerType.includes('date') || lowerType.includes('time')) return '2026-08-28 12:00:00';
    if (
      lowerType.includes('uniqueidentifier') ||
      lowerType.includes('uuid') ||
      lowerType.includes('guid')
    )
      return 'A0E0B998-3E2A-4B6A-B6FD-89A82D201A94';

    return `Sample_${colName}`;
  }

  // ==========================================
  // BULK COLUMN ACTIONS
  // ==========================================
  toggleAllSelect(checked: boolean) {
    this.columns.update((cols) => cols.map((c) => ({ ...c, selectedInSelect: checked })));
  }

  toggleAllInsert(checked: boolean) {
    this.columns.update((cols) => cols.map((c) => ({ ...c, selectedInInsert: checked })));
  }

  toggleAllUpdate(checked: boolean) {
    this.columns.update((cols) => cols.map((c) => ({ ...c, selectedInUpdate: checked })));
  }

  toggleAllWhere(checked: boolean) {
    this.columns.update((cols) => cols.map((c) => ({ ...c, isWhereKey: checked })));
  }

  resetColumnDefaults() {
    if (this.activeInputTab() === 'ddl' && this.ddlInput().trim()) {
      // Re-parse DDL to restore true default schema, column selections, and sample/default values
      this.parseDdl();
    } else if (this.activeInputTab() === 'ssms' && this.ssmsInput().trim()) {
      const { headers, rows } = this.parsedSsmsData();
      this.buildColumnsFromSsmsHeaders(headers, rows[0] ?? []);
    } else {
      // Fallback if no raw input is present
      this.columns.update((cols) => {
        const resetCols = cols.map((c) => ({
          ...c,
          selectedInSelect: true,
          selectedInInsert: !c.isIdentity,
          selectedInUpdate: !c.isIdentity && !c.isPrimaryKey,
          isWhereKey: c.isPrimaryKey,
          sampleValue: c.originalSampleValue ?? this.generateSampleValue(c.name, c.type, c.defaultValue),
        }));

        if (resetCols.length > 0 && !resetCols.some((c) => c.isWhereKey)) {
          const idCol = resetCols.find((c) => /^id$|_id$/i.test(c.name)) || resetCols[0];
          idCol.isWhereKey = true;
        }

        return resetCols;
      });
    }
  }

  updateColumnValue(index: number, field: keyof SqlColumn, value: any) {
    this.columns.update((cols) =>
      cols.map((col, i) => (i === index ? { ...col, [field]: value } : col)),
    );
  }

  private tsqlParameterName(column: SqlColumn): string {
    const columns = this.columns();
    let names = this.tsqlParameterNames.get(columns);
    if (!names) {
      names = new Map<SqlColumn, string>();
      const used = new Set<string>();
      for (const col of columns) {
        const safeName = col.name.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 120) || 'param';
        const base = `@${/^[A-Za-z_]/.test(safeName) ? safeName : `_${safeName}`}`;
        let candidate = base;
        let suffix = 2;
        while (used.has(candidate.toLowerCase())) {
          candidate = `${base}_${suffix++}`;
        }
        used.add(candidate.toLowerCase());
        names.set(col, candidate);
      }
      this.tsqlParameterNames.set(columns, names);
    }
    return names.get(column) ?? '@param';
  }

  private readonly tsqlParameterNames = new WeakMap<SqlColumn[], Map<SqlColumn, string>>();

  // ==========================================
  // FORMATTING & IDENTIFIER HELPERS
  // ==========================================
  formatIdentifier(name: string): string {
    const dial = this.dialect();
    const brackets = this.useSquareBrackets();
    if (!brackets) return name;
    if (dial === 'tsql') return `[${name.replace(/]/g, ']]')}]`;
    if (dial === 'postgres' || dial === 'sqlite') return `"${name.replace(/"/g, '""')}"`;
    if (dial === 'mysql') return `\`${name.replace(/`/g, '``')}\``;
    return name;
  }

  get fullTableName(): string {
    const schema = this.tableSchema().trim();
    const table = this.tableName().trim() || 'TableName';
    if (schema && schema !== 'dbo' && this.dialect() !== 'sqlite') {
      return `${this.formatIdentifier(schema)}.${this.formatIdentifier(table)}`;
    }
    if (this.dialect() === 'tsql' && schema) {
      return `${this.formatIdentifier(schema)}.${this.formatIdentifier(table)}`;
    }
    return this.formatIdentifier(table);
  }

  private formatSqlLiteral(val: string | undefined, type: string): string {
    if (val === undefined || val === null) return 'NULL';
    const trimmed = val.trim();
    if (trimmed.toUpperCase() === 'NULL') return 'NULL';

    const lowerType = type.toLowerCase();
    if (
      lowerType.includes('int') ||
      lowerType === 'bigint' ||
      lowerType === 'smallint' ||
      lowerType === 'tinyint'
    ) {
      if (!trimmed) return 'NULL';
      return /^-?\d+$/.test(trimmed) ? trimmed : '0';
    }
    if (
      lowerType.includes('decimal') ||
      lowerType.includes('numeric') ||
      lowerType.includes('float') ||
      lowerType.includes('real') ||
      lowerType.includes('money')
    ) {
      if (!trimmed) return 'NULL';
      const isNumeric = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed);
      return isNumeric && Number.isFinite(Number(trimmed)) ? trimmed : '0.00';
    }
    if (lowerType === 'bit' || lowerType === 'bool' || lowerType === 'boolean') {
      if (!trimmed) return 'NULL';
      if (trimmed.toLowerCase() === 'true' || trimmed === '1')
        return this.dialect() === 'postgres' ? 'TRUE' : '1';
      if (trimmed.toLowerCase() === 'false' || trimmed === '0')
        return this.dialect() === 'postgres' ? 'FALSE' : '0';
      return this.dialect() === 'postgres' ? 'FALSE' : '0';
    }

    const escaped = this.dialect() === 'mysql'
      ? val.replace(/\\/g, '\\\\').replace(/'/g, "''")
      : val.replace(/'/g, "''");
    return `'${escaped}'`;
  }

  /**
   * Returns the value expression to use for a column in generated SQL:
   * - DDL mode      → `@ColumnName`  (the caller/app supplies the value)
   * - SSMS paste mode → the real literal value from the pasted grid row
   * Falls back to `@ColumnName` if SSMS mode is active but no rows were parsed yet.
   */
  private valueExpr(c: SqlColumn, paramIndex?: number): string {
    if (this.activeInputTab() === 'ssms' && this.parsedSsmsData().rows.length > 0) {
      return this.formatSqlLiteral(c.sampleValue, c.type);
    }
    if (this.dialect() === 'postgres') {
      const idx = paramIndex ?? Math.max(this.columns().findIndex((column) => column.name === c.name) + 1, 1);
      return `$${idx}`;
    }
    return this.dialect() === 'mysql' || this.dialect() === 'sqlite' ? '?' : this.tsqlParameterName(c);
  }

  private createParamCounter(): (c: SqlColumn) => string {
    let seq = 0;
    return (c: SqlColumn) => {
      seq++;
      return this.valueExpr(c, seq);
    };
  }

  private isSsmsRowsActive(): boolean {
    return this.activeInputTab() === 'ssms' && this.parsedSsmsData().rows.length > 0;
  }

  private getSsmsRowContext(): { rows: string[][]; colIndexByName: Map<string, number> } {
    const { headers, rows } = this.parsedSsmsData();
    const colIndexByName = new Map<string, number>();
    headers.forEach((h, idx) => colIndexByName.set(h.toLowerCase(), idx));
    return { rows, colIndexByName };
  }

  private getSsmsCellLiteral(
    col: SqlColumn,
    row: string[],
    rowIndex: number,
    totalRows: number,
    colIndexByName: Map<string, number>,
  ): string {
    // Preserve Column Matrix inline edits when only one SSMS row is loaded.
    if (totalRows === 1 && rowIndex === 0) {
      return this.formatSqlLiteral(col.sampleValue, col.type);
    }
    const idx = colIndexByName.get(col.name.toLowerCase());
    const raw = idx !== undefined ? row[idx] : '';
    return this.formatSqlLiteral(raw, col.type);
  }

  private formatWhereEquality(col: SqlColumn, expr: string, isLiteral: boolean): string {
    if (isLiteral && expr === 'NULL') {
      return `${this.formatIdentifier(col.name)} IS NULL`;
    }
    return `${this.formatIdentifier(col.name)} = ${expr}`;
  }

  private buildMultiRowWhereClause(
    whereCols: SqlColumn[],
    rows: string[][],
    colIndexByName: Map<string, number>,
  ): string {
    if (whereCols.length === 0) return '';

    if (whereCols.length === 1) {
      const col = whereCols[0];
      const literals = Array.from(
        new Set(
          rows.map((row, idx) =>
            this.getSsmsCellLiteral(col, row, idx, rows.length, colIndexByName),
          ),
        ),
      );
      const nonNulls = literals.filter((lit) => lit !== 'NULL');
      const hasNull = literals.includes('NULL');
      const colIdent = this.formatIdentifier(col.name);

      if (nonNulls.length === 0) {
        return `\nWHERE ${colIdent} IS NULL`;
      }
      if (nonNulls.length === 1 && !hasNull) {
        return `\nWHERE ${colIdent} = ${nonNulls[0]}`;
      }
      const inPart = `${colIdent} IN (${nonNulls.join(', ')})`;
      return hasNull ? `\nWHERE (${inPart} OR ${colIdent} IS NULL)` : `\nWHERE ${inPart}`;
    }

    const rowGroups = Array.from(
      new Set(
        rows.map((row, idx) => {
          const preds = whereCols.map((col) =>
            this.formatWhereEquality(
              col,
              this.getSsmsCellLiteral(col, row, idx, rows.length, colIndexByName),
              true,
            ),
          );
          return `(${preds.join(' AND ')})`;
        }),
      ),
    );
    return `\nWHERE ${rowGroups.join('\n   OR ')}`;
  }

  private chunkArray<T>(items: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += chunkSize) {
      chunks.push(items.slice(i, i + chunkSize));
    }
    return chunks;
  }

  private variableDeclarations(cols: SqlColumn[]): string {
    if (!this.declareVarsAtTop() || this.isSsmsRowsActive() || this.dialect() !== 'tsql') {
      return '';
    }
    const uniqueCols = Array.from(new Map(cols.map((col) => [col.name, col])).values());
    if (uniqueCols.length === 0) return '';
    return (
      '-- =============================================\n' +
      '-- Declare Variables\n' +
      '-- =============================================\n' +
      uniqueCols
        .map((col) => {
          const sample = this.formatSqlLiteral(col.sampleValue, col.type);
          return `DECLARE ${this.tsqlParameterName(col)} ${col.fullType} = ${sample};`;
        })
        .join('\n') +
      '\n\n'
    );
  }

  private parseDelimitedRow(line: string, delimiter: string): string[] {
    const values: string[] = [];
    let value = '';
    let quoted = false;
    let wasQuoted = false;
    for (let index = 0; index < line.length; index++) {
      const character = line[index];
      if (character === '"') {
        if (quoted && line[index + 1] === '"') {
          value += '"';
          index++;
        } else {
          quoted = !quoted;
          wasQuoted = true;
        }
      } else if (character === delimiter && !quoted) {
        values.push(wasQuoted ? value : value.trim());
        value = '';
        wasQuoted = false;
      } else {
        value += character;
      }
    }
    values.push(wasQuoted ? value : value.trim());
    return values;
  }

  // ==========================================
  // SSMS GRID / TSV / CSV PARSER
  // ==========================================

  /** Called when SSMS textarea content changes.
   *  Updates the column matrix from headers and first data row. */
  onSsmsInputChange(value: string) {
    this.ssmsInput.set(value);
    this.activeInputTab.set('ssms');
    const firstLine = value.trim().split(/\r?\n/)[0] || '';
    const isTabSep = firstLine.includes('\t');
    const isCommaSep = this.parseDelimitedRow(firstLine, ',').length > 1;
    if (!isTabSep && !isCommaSep) {
      this.columns.set([]);
      return;
    }

    const separator = isTabSep ? '\t' : ',';
    const headers = this.parseDelimitedRow(firstLine, separator)
      .map((h) =>
        h
          .replace(/^\[|\]$/g, '')
          .trim(),
      )
      .filter(Boolean);

    // Parse first data row to infer types
    const lines = value.split(/\r?\n/).filter((line) => line.trim());
    const firstDataRow = lines.length > 1 ? this.parseDelimitedRow(lines[1], separator) : [];

    this.buildColumnsFromSsmsHeaders(headers, firstDataRow);
  }

  /** Builds the column matrix from pasted SSMS headers, inferring types from sample values. */
  private buildColumnsFromSsmsHeaders(headers: string[], sampleRow: string[] = []) {
    const parsedCols: SqlColumn[] = headers.map((h, i) => {
      const sampleVal = sampleRow[i] ?? '';
      const type = this.inferTypeFromValue(sampleVal, h);
      const fullType = this.typeToFullType(type);
      const isPk = i === 0 || /^id$|_id$/i.test(h);
      const resolvedSample =
        i < sampleRow.length ? sampleVal : this.generateSampleValue(h, type, undefined);
      return {
        name: h,
        type,
        fullType,
        nullable: !isPk,
        isPrimaryKey: isPk,
        isIdentity: isPk && /^id$/i.test(h),
        defaultValue: undefined,
        sampleValue: resolvedSample,
        originalSampleValue: resolvedSample,
        selectedInSelect: true,
        selectedInInsert: !isPk,
        selectedInUpdate: !isPk,
        isWhereKey: isPk,
      };
    });
    this.columns.set(parsedCols);
  }

  /** Infers SQL type from a sample value string and column name hint. */
  private inferTypeFromValue(val: string, colName = ''): string {
    if (val === '' || val.toUpperCase() === 'NULL') {
      // Fall back to name-based guess
      if (/^is|^has|active|flag|bit$/i.test(colName)) return 'BIT';
      if (/date|time/i.test(colName)) return 'DATETIME';
      if (/id$|count|score|visits|qty|amount/i.test(colName)) return 'INT';
      return 'VARCHAR';
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(val)) return 'DATETIME';
    if (/^\d+\.\d+$/.test(val)) return 'DECIMAL';
    if (/^\d+$/.test(val)) {
      const n = parseInt(val, 10);
      if (n === 0 || n === 1) {
        if (/^is|^has|active|flag/i.test(colName)) return 'BIT';
      }
      return 'INT';
    }
    if (val.toLowerCase() === 'true' || val.toLowerCase() === 'false') return 'BIT';
    return 'VARCHAR';
  }

  /** Returns a default full type string for a base type. */
  private typeToFullType(type: string): string {
    switch (type) {
      case 'INT':
        return 'int';
      case 'BIGINT':
        return 'bigint';
      case 'BIT':
        return 'bit';
      case 'DECIMAL':
        return 'decimal(18,2)';
      case 'DATETIME':
        return 'datetime';
      default:
        return 'varchar(255)';
    }
  }

  parsedSsmsData = computed(() => {
    const raw = this.ssmsInput().trim();
    if (!raw) return { headers: [], rows: [] };

    // Auto-detect separator: prefer tab, then comma
    const lines = raw.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length === 0) return { headers: [], rows: [] };

    const firstLine = lines[0];
    const separator = firstLine.includes('\t')
      ? '\t'
      : this.parseDelimitedRow(firstLine, ',').length > 1
        ? ','
        : '\t';

    const headers = this.parseDelimitedRow(firstLine, separator).map((h) =>
      h
        .replace(/^\[|\]$/g, '')
        .trim(),
    );
    const rows: string[][] = [];

    for (let i = 1; i < lines.length; i++) {
      const rowParts = this.parseDelimitedRow(lines[i], separator);
      if (rowParts.some((p) => p !== '')) rows.push(rowParts);
    }

    return { headers, rows };
  });

  // ==========================================
  // CODE GENERATION COMPUTEDS
  // ==========================================

  // 1. SELECT QUERY
  selectSql = computed(() => {
    const cols = this.columns();
    if (cols.length === 0) {
      return '-- BLOCKED: Parse a table definition or paste a result grid before generating SQL.';
    }
    const selCols = cols.filter((c) => c.selectedInSelect);
    const whereCols = cols.filter((c) => c.isWhereKey);
    const table = this.fullTableName;
    const varDecls = this.variableDeclarations([...selCols, ...whereCols]);
    const nolock = this.includeNolock() && this.dialect() === 'tsql' ? ' WITH (NOLOCK)' : '';
    const isSsms = this.isSsmsRowsActive();

    const colList =
      selCols.length > 0
        ? selCols.map((c) => `    ${this.formatIdentifier(c.name)}`).join(',\n')
        : '    *';

    let whereClause = '';
    if (whereCols.length > 0) {
      if (isSsms) {
        const { rows, colIndexByName } = this.getSsmsRowContext();
        whereClause = this.buildMultiRowWhereClause(whereCols, rows, colIndexByName);
      } else {
        const nextExpr = this.createParamCounter();
        whereClause =
          '\nWHERE ' +
          whereCols
            .map((c) => this.formatWhereEquality(c, nextExpr(c), false))
            .join('\n  AND ');
      }
    }

    let orderClause = '';
    if (this.includeOrderBy()) {
      const pk = cols.find((c) => c.isPrimaryKey) || cols[0];
      if (pk) {
        orderClause = `\nORDER BY ${this.formatIdentifier(pk.name)} ASC`;
      }
    }

    let pagingClause = '';
    if (this.includePagination()) {
      if (this.dialect() === 'tsql' && !orderClause) {
        orderClause = `\nORDER BY (SELECT NULL)`;
      }
      const offset = Math.max(0, Number(this.offsetValue()) || 0);
      const pageSize = Math.max(1, Math.floor(Number(this.pageSize()) || 1));
      pagingClause = this.dialect() === 'tsql'
        ? `\nOFFSET ${offset} ROWS\nFETCH NEXT ${pageSize} ROWS ONLY`
        : `\nLIMIT ${pageSize} OFFSET ${offset}`;
    }

    return varDecls + `SELECT\n${colList}\nFROM ${table}${nolock}${whereClause}${orderClause}${pagingClause};`;
  });

  // 2. INSERT QUERY
  insertSql = computed(() => {
    const cols = this.columns();
    if (cols.length === 0) {
      return '-- BLOCKED: Parse a table definition or paste a result grid before generating SQL.';
    }
    const insCols = cols.filter((c) => c.selectedInInsert);
    const whereCols = cols.filter((c) => c.isWhereKey);
    const table = this.fullTableName;
    const guard = this.guardCondition();

    if (insCols.length === 0) {
      if (this.dialect() === 'mysql') {
        return `-- No columns selected for INSERT.\nINSERT INTO ${table} () VALUES ();`;
      }
      return `-- No columns selected for INSERT.\nINSERT INTO ${table} DEFAULT VALUES;`;
    }

    const columnNames = insCols.map((c) => this.formatIdentifier(c.name)).join(', ');
    const colNamesMultiline = insCols.map((c) => `    ${this.formatIdentifier(c.name)}`).join(',\n');

    if (this.isSsmsRowsActive()) {
      const { rows, colIndexByName } = this.getSsmsRowContext();
      const checkCols = whereCols.length > 0 ? whereCols : insCols.slice(0, 1);

      if (guard === 'if_not_exists' && this.dialect() === 'tsql') {
        return rows
          .map((row, rowIdx) => {
            const rowVals = insCols.map((c) =>
              this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName),
            );
            const checkCondition = checkCols
              .map((c) =>
                this.formatWhereEquality(
                  c,
                  this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName),
                  true,
                ),
              )
              .join(' AND ');
            return (
              `BEGIN TRANSACTION;\n` +
              `IF NOT EXISTS (\n    SELECT 1 FROM ${table} WITH (UPDLOCK, HOLDLOCK) WHERE ${checkCondition}\n)\n` +
              `BEGIN\n    INSERT INTO ${table} (\n    ${columnNames}\n    )\n    VALUES (\n    ${rowVals.join(', ')}\n    );\nEND\n` +
              `COMMIT TRANSACTION;`
            );
          })
          .join('\n\n');
      }

      const rowTuples = rows.map((row, rowIdx) => {
        const vals = insCols.map((c) =>
          this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName),
        );
        return `    (${vals.join(', ')})`;
      });
      const chunks = this.dialect() === 'tsql' ? this.chunkArray(rowTuples, 1000) : [rowTuples];

      return chunks
        .map((chunk) => {
          const valuesBlock = chunk.join(',\n');
          if (guard === 'if_not_exists') {
            if (this.dialect() === 'mysql') {
              return `INSERT IGNORE INTO ${table} (${columnNames})\nVALUES\n${valuesBlock};`;
            }
            if (this.dialect() === 'sqlite') {
              return `INSERT OR IGNORE INTO ${table} (${columnNames})\nVALUES\n${valuesBlock};`;
            }
            if (this.dialect() === 'postgres') {
              const conflictCols = checkCols.map((col) => this.formatIdentifier(col.name)).join(', ');
              return `INSERT INTO ${table} (${columnNames})\nVALUES\n${valuesBlock}\nON CONFLICT (${conflictCols}) DO NOTHING;`;
            }
          }
          if (rows.length === 1) {
            const singleVals = insCols
              .map((c) => this.getSsmsCellLiteral(c, rows[0], 0, 1, colIndexByName))
              .map((v) => `    ${v}`)
              .join(',\n');
            return `INSERT INTO ${table} (\n${colNamesMultiline}\n)\nVALUES (\n${singleVals}\n);`;
          }
          return `INSERT INTO ${table} (\n${colNamesMultiline}\n)\nVALUES\n${valuesBlock};`;
        })
        .join('\n\n');
    }

    const varDecls = this.variableDeclarations([...insCols, ...whereCols]);
    const nextExpr = this.createParamCounter();
    const exprs = insCols.map((c) => nextExpr(c));
    const colValues = exprs.map((e) => `    ${e}`).join(',\n');
    const values = exprs.join(', ');
    let body = `INSERT INTO ${table} (\n${colNamesMultiline}\n)\nVALUES (\n${colValues}\n);`;

    if (guard === 'if_not_exists') {
      if (this.dialect() === 'mysql') {
        body = `INSERT IGNORE INTO ${table} (${columnNames}) VALUES (${values});`;
      } else if (this.dialect() === 'sqlite') {
        body = `INSERT OR IGNORE INTO ${table} (${columnNames}) VALUES (${values});`;
      } else if (this.dialect() === 'postgres') {
        const conflictCols = (whereCols.length > 0 ? whereCols : insCols.slice(0, 1))
          .map((col) => this.formatIdentifier(col.name)).join(', ');
        body = `INSERT INTO ${table} (${columnNames}) VALUES (${values}) ON CONFLICT (${conflictCols}) DO NOTHING;`;
      } else {
        const checkCols = whereCols.length > 0 ? whereCols : insCols.slice(0, 1);
        const checkCondition = checkCols
          .map((c) => `${this.formatIdentifier(c.name)} = ${this.valueExpr(c)}`)
          .join(' AND ');
        body =
          `BEGIN TRANSACTION;\n` +
          `IF NOT EXISTS (\n    SELECT 1 FROM ${table} WITH (UPDLOCK, HOLDLOCK) WHERE ${checkCondition}\n)\n` +
          `BEGIN\n    INSERT INTO ${table} (\n    ${columnNames}\n    )\n    VALUES (\n    ${values}\n    );\nEND`;
        body += '\nCOMMIT TRANSACTION;';
      }
    }

    return varDecls + body;
  });

  // 3. UPDATE QUERY
  updateSql = computed(() => {
    const cols = this.columns();
    const updCols = cols.filter((c) => c.selectedInUpdate);
    const whereCols = cols.filter((c) => c.isWhereKey);
    const table = this.fullTableName;
    const guard = this.guardCondition();

    if (updCols.length === 0) {
      return `-- No columns selected for UPDATE.`;
    }
    if (whereCols.length === 0) {
      return `-- BLOCKED: Select at least one WHERE key before generating an UPDATE.`;
    }

    if (this.isSsmsRowsActive()) {
      const { rows, colIndexByName } = this.getSsmsRowContext();
      return rows
        .map((row, rowIdx) => {
          const setClauses = updCols
            .map(
              (c) =>
                `    ${this.formatIdentifier(c.name)} = ${this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName)}`,
            )
            .join(',\n');
          const wherePreds = whereCols.map((c) =>
            this.formatWhereEquality(
              c,
              this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName),
              true,
            ),
          );
          const whereClause = `\nWHERE ${wherePreds.join('\n  AND ')}`;

          if (guard === 'if_not_exists' && this.dialect() === 'tsql') {
            const checkCondition = wherePreds.join(' AND ');
            return `IF EXISTS (\n    SELECT 1 FROM ${table} WHERE ${checkCondition}\n)\nBEGIN\n    UPDATE ${table}\n    SET\n${setClauses}${whereClause};\nEND`;
          }
          return `UPDATE ${table}\nSET\n${setClauses}${whereClause};`;
        })
        .join('\n\n');
    }

    const varDecls = this.variableDeclarations([...updCols, ...whereCols]);
    const nextExpr = this.createParamCounter();

    const setClauses = updCols
      .map((c) => `    ${this.formatIdentifier(c.name)} = ${nextExpr(c)}`)
      .join(',\n');
    const whereClause =
      '\nWHERE ' +
      whereCols
        .map((c) => this.formatWhereEquality(c, nextExpr(c), false))
        .join('\n  AND ');

    let body = `UPDATE ${table}\nSET\n${setClauses}${whereClause};`;

    if (guard === 'if_not_exists' && this.dialect() === 'tsql') {
      const checkCondition = whereCols
        .map((c) => `${this.formatIdentifier(c.name)} = ${this.valueExpr(c)}`)
        .join(' AND ');
      body = `IF EXISTS (\n    SELECT 1 FROM ${table} WHERE ${checkCondition}\n)\nBEGIN\n    UPDATE ${table}\n    SET\n    ${setClauses}${whereClause};\nEND`;
    }

    return varDecls + body;
  });

  // 4. DELETE QUERY
  deleteSql = computed(() => {
    const cols = this.columns();
    const whereCols = cols.filter((c) => c.isWhereKey);
    const table = this.fullTableName;
    const softDelCol = this.softDeleteColumn();
    const isSoft = this.enableSoftDelete();

    if (whereCols.length === 0) {
      return `-- BLOCKED: Select at least one WHERE key before generating a DELETE.`;
    }

    const buildStatement = (whereClause: string) =>
      isSoft
        ? `UPDATE ${table}\nSET ${this.formatIdentifier(softDelCol)} = 0${whereClause};`
        : `DELETE FROM ${table}${whereClause};`;

    if (this.isSsmsRowsActive()) {
      const { rows, colIndexByName } = this.getSsmsRowContext();
      if (whereCols.length === 1 || rows.length === 1) {
        return buildStatement(this.buildMultiRowWhereClause(whereCols, rows, colIndexByName));
      }
      return rows
        .map((row, rowIdx) => {
          const whereClause =
            '\nWHERE ' +
            whereCols
              .map((c) =>
                this.formatWhereEquality(
                  c,
                  this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName),
                  true,
                ),
              )
              .join('\n  AND ');
          return buildStatement(whereClause);
        })
        .join('\n\n');
    }

    const varDecls = this.variableDeclarations(whereCols);
    const nextExpr = this.createParamCounter();
    const whereClause =
      '\nWHERE ' +
      whereCols
        .map((c) => this.formatWhereEquality(c, nextExpr(c), false))
        .join('\n  AND ');

    return varDecls + buildStatement(whereClause);
  });

  // 5. UPSERT / MERGE QUERY
  upsertSql = computed(() => {
    const cols = this.columns();
    const insCols = cols.filter((c) => c.selectedInInsert);
    const updCols = cols.filter((c) => c.selectedInUpdate);
    const whereCols = cols.filter((c) => c.isWhereKey);
    const table = this.fullTableName;
    const guard = this.guardCondition();

    if (cols.length === 0 || insCols.length === 0) {
      return `-- No insertable columns selected for UPSERT.`;
    }

    if (this.isSsmsRowsActive()) {
      const { rows, colIndexByName } = this.getSsmsRowContext();
      const keyCols = whereCols.length > 0 ? whereCols : [cols[0]];

      if (this.dialect() !== 'tsql') {
        const upsertInsCols = Array.from(
          new Map([...keyCols, ...insCols].map((c) => [c.name, c])).values(),
        );
        const colList = upsertInsCols.map((col) => this.formatIdentifier(col.name)).join(', ');
        const valuesBlock = rows
          .map((row, rowIdx) => {
            const vals = upsertInsCols.map((col) =>
              this.getSsmsCellLiteral(col, row, rowIdx, rows.length, colIndexByName),
            );
            return `    (${vals.join(', ')})`;
          })
          .join(',\n');

        if (this.dialect() === 'mysql') {
          const assignments = updCols.map(
            (col) => `${this.formatIdentifier(col.name)} = VALUES(${this.formatIdentifier(col.name)})`,
          );
          return `INSERT INTO ${table} (${colList})\nVALUES\n${valuesBlock}${assignments.length ? `\nON DUPLICATE KEY UPDATE ${assignments.join(', ')}` : ''};`;
        }

        const conflictCols = keyCols.map((col) => this.formatIdentifier(col.name)).join(', ');
        const assignments = updCols.map(
          (col) => `${this.formatIdentifier(col.name)} = EXCLUDED.${this.formatIdentifier(col.name)}`,
        );
        const conflictAction = assignments.length
          ? `DO UPDATE SET ${assignments.join(', ')}`
          : 'DO NOTHING';
        return `INSERT INTO ${table} (${colList})\nVALUES\n${valuesBlock}\nON CONFLICT (${conflictCols}) ${conflictAction};`;
      }

      if (guard === 'merge') {
        const onCondition = keyCols
          .map(
            (k) =>
              `Target.${this.formatIdentifier(k.name)} = Source.${this.formatIdentifier(k.name)}`,
          )
          .join(' AND ');
        const setClauses = updCols
          .map(
            (c) =>
              `    Target.${this.formatIdentifier(c.name)} = Source.${this.formatIdentifier(c.name)}`,
          )
          .join(',\n');
        const insNames = insCols.map((c) => this.formatIdentifier(c.name)).join(', ');
        const insValues = insCols.map((c) => `Source.${this.formatIdentifier(c.name)}`).join(', ');
        const matchedClause = setClauses
          ? `WHEN MATCHED THEN\n    UPDATE SET\n${setClauses}\n`
          : '';
        const sourceCols = Array.from(new Set([...keyCols, ...insCols, ...updCols]));
        const sourceColNames = sourceCols.map((c) => this.formatIdentifier(c.name)).join(', ');

        if (rows.length === 1) {
          const sourceSelect = sourceCols
            .map(
              (c) =>
                `${this.getSsmsCellLiteral(c, rows[0], 0, 1, colIndexByName)} AS ${this.formatIdentifier(c.name)}`,
            )
            .join(', ');
          return (
            `MERGE INTO ${table} WITH (HOLDLOCK) AS Target\n` +
            `USING (SELECT ${sourceSelect}) AS Source\n` +
            `ON (${onCondition})\n` +
            matchedClause +
            `WHEN NOT MATCHED THEN\n` +
            `    INSERT (${insNames})\n` +
            `    VALUES (${insValues});`
          );
        }

        const rowTuples = rows.map((row, rowIdx) => {
          const vals = sourceCols.map((c) =>
            this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName),
          );
          return `    (${vals.join(', ')})`;
        });
        return this.chunkArray(rowTuples, 1000)
          .map(
            (chunk) =>
              `MERGE INTO ${table} WITH (HOLDLOCK) AS Target\n` +
              `USING (\n    VALUES\n${chunk.join(',\n')}\n) AS Source (${sourceColNames})\n` +
              `ON (${onCondition})\n` +
              matchedClause +
              `WHEN NOT MATCHED THEN\n` +
              `    INSERT (${insNames})\n` +
              `    VALUES (${insValues});`,
          )
          .join('\n\n');
      }

      // T-SQL IF EXISTS ... UPDATE ... ELSE ... INSERT ... per row
      const insNames = insCols.map((c) => this.formatIdentifier(c.name)).join(', ');
      return rows
        .map((row, rowIdx) => {
          const checkPreds = keyCols.map((c) =>
            this.formatWhereEquality(
              c,
              this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName),
              true,
            ),
          );
          const checkCondition = checkPreds.join(' AND ');
          const setClauses = updCols
            .map(
              (c) =>
                `        ${this.formatIdentifier(c.name)} = ${this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName)}`,
            )
            .join(',\n');
          const insValues = insCols
            .map((c) => this.getSsmsCellLiteral(c, row, rowIdx, rows.length, colIndexByName))
            .join(', ');
          const updateBranch = setClauses
            ? `    UPDATE ${table}\n    SET\n${setClauses}\n    WHERE ${checkCondition};\n`
            : `    -- No update columns selected.\n`;
          return (
            `BEGIN TRANSACTION;\n` +
            `IF EXISTS (\n    SELECT 1 FROM ${table} WITH (UPDLOCK, HOLDLOCK) WHERE ${checkCondition}\n)\n` +
            `BEGIN\n` +
            updateBranch +
            `END\n` +
            `ELSE\n` +
            `BEGIN\n` +
            `    INSERT INTO ${table} (${insNames})\n` +
            `    VALUES (${insValues});\n` +
            `END\n` +
            `COMMIT TRANSACTION;`
          );
        })
        .join('\n\n');
    }

    const varDecls = this.variableDeclarations([...insCols, ...updCols, ...whereCols]);

    if (this.dialect() !== 'tsql') {
      const keyCols = whereCols.length > 0 ? whereCols : [cols[0]];
      const upsertInsCols = Array.from(new Map([...keyCols, ...insCols].map((c) => [c.name, c])).values());
      const nextExpr = this.createParamCounter();
      if (this.dialect() === 'mysql') {
        const assignments = updCols.map((col) =>
          `${this.formatIdentifier(col.name)} = VALUES(${this.formatIdentifier(col.name)})`,
        );
        return `INSERT INTO ${table} (${upsertInsCols.map((col) => this.formatIdentifier(col.name)).join(', ')}) VALUES (${upsertInsCols.map((col) => nextExpr(col)).join(', ')})${assignments.length ? ` ON DUPLICATE KEY UPDATE ${assignments.join(', ')}` : ''};`;
      }
      const conflictCols = keyCols.map((col) => this.formatIdentifier(col.name)).join(', ');
      const assignments = updCols.map((col) =>
        `${this.formatIdentifier(col.name)} = EXCLUDED.${this.formatIdentifier(col.name)}`,
      );
      const conflictAction = assignments.length
        ? `DO UPDATE SET ${assignments.join(', ')}`
        : 'DO NOTHING';
      return `INSERT INTO ${table} (${upsertInsCols.map((col) => this.formatIdentifier(col.name)).join(', ')}) VALUES (${upsertInsCols.map((col) => nextExpr(col)).join(', ')}) ON CONFLICT (${conflictCols}) ${conflictAction};`;
    }

    if (guard === 'merge') {
      // ANSI / T-SQL MERGE statement
      const matchKey = whereCols.length > 0 ? whereCols : [cols[0]];
      const onCondition = matchKey
        .map(
          (k) =>
            `Target.${this.formatIdentifier(k.name)} = Source.${this.formatIdentifier(k.name)}`,
        )
        .join(' AND ');
      const setClauses = updCols
        .map(
          (c) =>
            `    Target.${this.formatIdentifier(c.name)} = Source.${this.formatIdentifier(c.name)}`,
        )
        .join(',\n');
      const insNames = insCols.map((c) => this.formatIdentifier(c.name)).join(', ');
      const insValues = insCols.map((c) => `Source.${this.formatIdentifier(c.name)}`).join(', ');

      if (matchKey.length === 0) {
        return `-- BLOCKED: Select at least one match key before generating MERGE.`;
      }

      const sourceCols = Array.from(new Set([...matchKey, ...insCols, ...updCols]));
      const sourceSelect = sourceCols
        .map((c) => `${this.valueExpr(c)} AS ${this.formatIdentifier(c.name)}`)
        .join(', ');

      const matchedClause = setClauses
        ? `WHEN MATCHED THEN\n    UPDATE SET\n${setClauses}\n`
        : '';
      const mergeBody =
        `MERGE INTO ${table} WITH (HOLDLOCK) AS Target\n` +
        `USING (SELECT ${sourceSelect}) AS Source\n` +
        `ON (${onCondition})\n` +
        matchedClause +
        `WHEN NOT MATCHED THEN\n` +
        `    INSERT (${insNames})\n` +
        `    VALUES (${insValues});`;

      return varDecls + mergeBody;
    }

    // Classic IF EXISTS ... UPDATE ... ELSE ... INSERT ...
    const checkCols = whereCols.length > 0 ? whereCols : [cols[0]];
    const checkCondition = checkCols
      .map((c) => `${this.formatIdentifier(c.name)} = ${this.valueExpr(c)}`)
      .join(' AND ');
    const setClauses = updCols
      .map((c) => `        ${this.formatIdentifier(c.name)} = ${this.valueExpr(c)}`)
      .join(',\n');
    const whereClause = checkCols
      .map((c) => `${this.formatIdentifier(c.name)} = ${this.valueExpr(c)}`)
      .join(' AND ');

    const insNames = insCols.map((c) => this.formatIdentifier(c.name)).join(', ');
    const insValues = insCols.map((c) => this.valueExpr(c)).join(', ');

    const ifExistsBody =
      `BEGIN TRANSACTION;\n` +
      `IF EXISTS (\n    SELECT 1 FROM ${table} WITH (UPDLOCK, HOLDLOCK) WHERE ${checkCondition}\n)\n` +
      `BEGIN\n` +
      `    UPDATE ${table}\n` +
      `    SET\n${setClauses}\n` +
      `    WHERE ${whereClause};\n` +
      `END\n` +
      `ELSE\n` +
      `BEGIN\n` +
      `    INSERT INTO ${table} (${insNames})\n` +
      `    VALUES (${insValues});\n` +
      `END\n` +
      `COMMIT TRANSACTION;`;

    return varDecls + ifExistsBody;
  });

  // Raw Active SQL based on active output tab
  activeRawSql = computed(() => {
    const tab = this.activeOutputTab();
    switch (tab) {
      case 'select':
        return this.selectSql();
      case 'insert':
        return this.insertSql();
      case 'update':
        return this.updateSql();
      case 'delete':
        return this.deleteSql();
      case 'upsert':
        return this.upsertSql();
      default:
        return this.selectSql();
    }
  });

  // Formatted Output SQL
  generatedSql = computed(() =>
    formatSqlByMode(this.activeRawSql(), this.outputFormat(), this.dialect()),
  );

  // Copy to Clipboard
  copySql() {
    copyWithSignal(this.generatedSql(), this.copied);
  }
}
