import {
  parseSqlDdl,
  type ParsedColumn,
  type ParsedForeignKey,
  type ParsedPrimaryKey,
  type ParsedTable,
  type ParserDiagnostic,
  type SqlParserDialect,
} from './sql-ddl-parser';

export type MigrationDialect = Exclude<SqlParserDialect, 'auto'>;

export interface SqlSchemaDiffOptions {
  dialect?: MigrationDialect;
  includeDrops?: boolean;
  wrapInTransaction?: boolean;
}

export interface ColumnDiff {
  kind: 'added' | 'removed' | 'modified';
  columnName: string;
  source?: ParsedColumn;
  target?: ParsedColumn;
  changes: string[];
}

export interface KeyDiff {
  kind: 'added' | 'removed' | 'modified';
  label: string;
  details: string[];
}

export interface TableDiff {
  kind: 'added' | 'removed' | 'modified';
  tableKey: string;
  schema?: string;
  tableName: string;
  source?: ParsedTable;
  target?: ParsedTable;
  columnDiffs: ColumnDiff[];
  primaryKeyDiff?: KeyDiff;
  foreignKeyDiffs: KeyDiff[];
}

export interface SqlSchemaDiffResult {
  dialect: MigrationDialect;
  tableDiffs: TableDiff[];
  addedTablesCount: number;
  removedTablesCount: number;
  modifiedTablesCount: number;
  sourceDiagnostics: ParserDiagnostic[];
  targetDiagnostics: ParserDiagnostic[];
  migrationScript: string;
  hasDestructiveChanges: boolean;
}

function tableLookupKey(table: ParsedTable): string {
  return table.schema ? `${table.schema.toLowerCase()}.${table.name.toLowerCase()}` : table.name.toLowerCase();
}

function quoteIdent(name: string, dialect: MigrationDialect): string {
  const clean = name.replace(/[\[\]"`]/g, '');
  if (dialect === 'mysql') return `\`${clean}\``;
  if (dialect === 'tsql') return `[${clean}]`;
  return `"${clean}"`;
}

function quoteTable(table: { schema?: string; name: string }, dialect: MigrationDialect): string {
  if (table.schema && dialect !== 'mysql' && dialect !== 'sqlite') {
    return `${quoteIdent(table.schema, dialect)}.${quoteIdent(table.name, dialect)}`;
  }
  return quoteIdent(table.name, dialect);
}

function normalizeDefault(val?: string): string {
  if (!val) return '';
  let trimmed = val.trim();
  while (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed.toLowerCase();
}

function normalizeType(col: ParsedColumn): string {
  return col.fullType.replace(/\s+/g, ' ').trim().toLowerCase();
}

function fkSignature(fk: ParsedForeignKey): string {
  const cols = fk.columns.map((c) => c.toLowerCase()).join(',');
  const refTbl = (fk.referencedSchema ? `${fk.referencedSchema}.${fk.referencedTable}` : fk.referencedTable).toLowerCase();
  const refCols = fk.referencedColumns.map((c) => c.toLowerCase()).join(',');
  return `${cols}->${refTbl}(${refCols})`;
}

function formatColumnSpec(col: ParsedColumn, dialect: MigrationDialect): string {
  const parts: string[] = [quoteIdent(col.name, dialect), col.fullType];
  if (col.isIdentity) {
    if (dialect === 'tsql') parts.push('IDENTITY(1,1)');
    else if (dialect === 'mysql') parts.push('AUTO_INCREMENT');
  }
  parts.push(col.nullable ? 'NULL' : 'NOT NULL');
  if (col.defaultValue) {
    parts.push(`DEFAULT ${col.defaultValue}`);
  }
  return parts.join(' ');
}

function formatFkConstraint(
  table: ParsedTable,
  fk: ParsedForeignKey,
  dialect: MigrationDialect,
): string {
  const name = fk.name || `FK_${table.name}_${fk.columns.join('_')}`;
  const cols = fk.columns.map((c) => quoteIdent(c, dialect)).join(', ');
  const refTable = quoteTable(
    { schema: fk.referencedSchema, name: fk.referencedTable },
    dialect,
  );
  const refCols = fk.referencedColumns.map((c) => quoteIdent(c, dialect)).join(', ');
  let stmt = `CONSTRAINT ${quoteIdent(name, dialect)} FOREIGN KEY (${cols}) REFERENCES ${refTable} (${refCols})`;
  if (fk.onDelete) stmt += ` ON DELETE ${fk.onDelete}`;
  if (fk.onUpdate) stmt += ` ON UPDATE ${fk.onUpdate}`;
  return stmt;
}

function formatPkConstraint(
  table: ParsedTable,
  pk: ParsedPrimaryKey,
  dialect: MigrationDialect,
): string {
  const name = pk.name || `PK_${table.name}`;
  const cols = pk.columns.map((c) => quoteIdent(c, dialect)).join(', ');
  return `CONSTRAINT ${quoteIdent(name, dialect)} PRIMARY KEY (${cols})`;
}

function comparePrimaryKeys(
  sourcePk?: ParsedPrimaryKey,
  targetPk?: ParsedPrimaryKey,
): KeyDiff | undefined {
  if (!sourcePk && !targetPk) return undefined;
  if (!sourcePk && targetPk) {
    return {
      kind: 'added',
      label: targetPk.name || 'PRIMARY KEY',
      details: [`Added PK (${targetPk.columns.join(', ')})`],
    };
  }
  if (sourcePk && !targetPk) {
    return {
      kind: 'removed',
      label: sourcePk.name || 'PRIMARY KEY',
      details: [`Removed PK (${sourcePk.columns.join(', ')})`],
    };
  }

  const srcCols = sourcePk!.columns.map((c) => c.toLowerCase()).join(',');
  const tgtCols = targetPk!.columns.map((c) => c.toLowerCase()).join(',');
  if (srcCols !== tgtCols) {
    return {
      kind: 'modified',
      label: targetPk!.name || sourcePk!.name || 'PRIMARY KEY',
      details: [
        `Columns changed: (${sourcePk!.columns.join(', ')}) -> (${targetPk!.columns.join(', ')})`,
      ],
    };
  }

  return undefined;
}

function compareForeignKeys(
  sourceFks: ParsedForeignKey[],
  targetFks: ParsedForeignKey[],
): { diffs: KeyDiff[]; toDrop: ParsedForeignKey[]; toAdd: ParsedForeignKey[] } {
  const diffs: KeyDiff[] = [];
  const toDrop: ParsedForeignKey[] = [];
  const toAdd: ParsedForeignKey[] = [];

  const srcBySig = new Map<string, ParsedForeignKey>();
  const tgtBySig = new Map<string, ParsedForeignKey>();

  for (const fk of sourceFks) srcBySig.set(fkSignature(fk), fk);
  for (const fk of targetFks) tgtBySig.set(fkSignature(fk), fk);

  for (const [sig, srcFk] of srcBySig.entries()) {
    const tgtFk = tgtBySig.get(sig);
    if (!tgtFk) {
      diffs.push({
        kind: 'removed',
        label: srcFk.name || `FK (${srcFk.columns.join(', ')})`,
        details: [`Removed FK ${srcFk.columns.join(', ')} -> ${srcFk.referencedTable}(${srcFk.referencedColumns.join(', ')})`],
      });
      toDrop.push(srcFk);
    } else {
      const changes: string[] = [];
      if ((srcFk.onDelete ?? '') !== (tgtFk.onDelete ?? '')) {
        changes.push(`ON DELETE: ${srcFk.onDelete ?? 'NO ACTION'} -> ${tgtFk.onDelete ?? 'NO ACTION'}`);
      }
      if ((srcFk.onUpdate ?? '') !== (tgtFk.onUpdate ?? '')) {
        changes.push(`ON UPDATE: ${srcFk.onUpdate ?? 'NO ACTION'} -> ${tgtFk.onUpdate ?? 'NO ACTION'}`);
      }
      if (changes.length > 0) {
        diffs.push({
          kind: 'modified',
          label: tgtFk.name || srcFk.name || `FK (${tgtFk.columns.join(', ')})`,
          details: changes,
        });
        toDrop.push(srcFk);
        toAdd.push(tgtFk);
      }
    }
  }

  for (const [sig, tgtFk] of tgtBySig.entries()) {
    if (!srcBySig.has(sig)) {
      diffs.push({
        kind: 'added',
        label: tgtFk.name || `FK (${tgtFk.columns.join(', ')})`,
        details: [`Added FK ${tgtFk.columns.join(', ')} -> ${tgtFk.referencedTable}(${tgtFk.referencedColumns.join(', ')})`],
      });
      toAdd.push(tgtFk);
    }
  }

  return { diffs, toDrop, toAdd };
}

/**
 * Compares Source and Target SQL DDL scripts and produces structured table, column,
 * primary key, and foreign key differences along with a reviewable migration script.
 */
export function diffSqlSchemas(
  sourceDdl: string,
  targetDdl: string,
  options: SqlSchemaDiffOptions = {},
): SqlSchemaDiffResult {
  const dialect: MigrationDialect = options.dialect ?? 'tsql';
  const includeDrops = options.includeDrops ?? true;
  const wrapInTransaction = options.wrapInTransaction ?? true;

  const sourceParsed = parseSqlDdl(sourceDdl, dialect);
  const targetParsed = parseSqlDdl(targetDdl, dialect);

  const sourceMap = new Map<string, ParsedTable>();
  const targetMap = new Map<string, ParsedTable>();
  for (const t of sourceParsed.tables) sourceMap.set(tableLookupKey(t), t);
  for (const t of targetParsed.tables) targetMap.set(tableLookupKey(t), t);

  const tableDiffs: TableDiff[] = [];
  const dropFkStatements: string[] = [];
  const dropPkStatements: string[] = [];
  const createTableStatements: string[] = [];
  const alterAddColStatements: string[] = [];
  const alterModifyColStatements: string[] = [];
  const dropColStatements: string[] = [];
  const addPkStatements: string[] = [];
  const addFkStatements: string[] = [];
  const dropTableStatements: string[] = [];

  let addedTablesCount = 0;
  let removedTablesCount = 0;
  let modifiedTablesCount = 0;
  let hasDestructiveChanges = false;

  // 1. Removed tables
  for (const [key, srcTable] of sourceMap.entries()) {
    if (!targetMap.has(key)) {
      removedTablesCount++;
      hasDestructiveChanges = true;
      tableDiffs.push({
        kind: 'removed',
        tableKey: key,
        schema: srcTable.schema,
        tableName: srcTable.name,
        source: srcTable,
        columnDiffs: srcTable.columns.map((c) => ({
          kind: 'removed',
          columnName: c.name,
          source: c,
          changes: ['Table removed'],
        })),
        foreignKeyDiffs: [],
      });

      const tblRef = quoteTable(srcTable, dialect);
      if (includeDrops) {
        dropTableStatements.push(`-- WARNING: Destructive change — review before running\nDROP TABLE ${tblRef};`);
      } else {
        dropTableStatements.push(`-- Skipped destructive drop (enable "Include DROP statements" to emit):\n-- DROP TABLE ${tblRef};`);
      }
    }
  }

  // 2. Added tables
  for (const [key, tgtTable] of targetMap.entries()) {
    if (!sourceMap.has(key)) {
      addedTablesCount++;
      tableDiffs.push({
        kind: 'added',
        tableKey: key,
        schema: tgtTable.schema,
        tableName: tgtTable.name,
        target: tgtTable,
        columnDiffs: tgtTable.columns.map((c) => ({
          kind: 'added',
          columnName: c.name,
          target: c,
          changes: [`New column (${c.fullType})`],
        })),
        foreignKeyDiffs: tgtTable.foreignKeys.map((fk) => ({
          kind: 'added',
          label: fk.name || `FK (${fk.columns.join(', ')})`,
          details: [`Added FK -> ${fk.referencedTable}(${fk.referencedColumns.join(', ')})`],
        })),
      });

      const tblRef = quoteTable(tgtTable, dialect);
      const defs = tgtTable.columns.map((c) => `  ${formatColumnSpec(c, dialect)}`);
      if (tgtTable.primaryKey) {
        defs.push(`  ${formatPkConstraint(tgtTable, tgtTable.primaryKey, dialect)}`);
      }
      createTableStatements.push(`CREATE TABLE ${tblRef} (\n${defs.join(',\n')}\n);`);

      for (const fk of tgtTable.foreignKeys) {
        if (dialect === 'sqlite') {
          addFkStatements.push(`-- Note: SQLite requires FKs inline in CREATE TABLE (${tgtTable.name}: ${fk.columns.join(', ')} -> ${fk.referencedTable})`);
        } else {
          addFkStatements.push(
            `ALTER TABLE ${tblRef} ADD ${formatFkConstraint(tgtTable, fk, dialect)};`,
          );
        }
      }
    }
  }

  // 3. Modified tables
  for (const [key, srcTable] of sourceMap.entries()) {
    const tgtTable = targetMap.get(key);
    if (!tgtTable) continue;

    const tblRef = quoteTable(tgtTable, dialect);
    const colDiffs: ColumnDiff[] = [];
    const srcCols = new Map(srcTable.columns.map((c) => [c.name.toLowerCase(), c]));
    const tgtCols = new Map(tgtTable.columns.map((c) => [c.name.toLowerCase(), c]));

    for (const [colKey, tgtCol] of tgtCols.entries()) {
      const srcCol = srcCols.get(colKey);
      if (!srcCol) {
        colDiffs.push({
          kind: 'added',
          columnName: tgtCol.name,
          target: tgtCol,
          changes: [`Added (${tgtCol.fullType}, ${tgtCol.nullable ? 'NULL' : 'NOT NULL'})`],
        });
        alterAddColStatements.push(
          `ALTER TABLE ${tblRef} ADD ${dialect === 'postgres' ? 'COLUMN ' : ''}${formatColumnSpec(tgtCol, dialect)};`,
        );
      } else {
        const changes: string[] = [];
        if (normalizeType(srcCol) !== normalizeType(tgtCol)) {
          changes.push(`Type: ${srcCol.fullType} -> ${tgtCol.fullType}`);
        }
        if (srcCol.nullable !== tgtCol.nullable) {
          changes.push(`Nullability: ${srcCol.nullable ? 'NULL' : 'NOT NULL'} -> ${tgtCol.nullable ? 'NULL' : 'NOT NULL'}`);
        }
        if (normalizeDefault(srcCol.defaultValue) !== normalizeDefault(tgtCol.defaultValue)) {
          changes.push(`Default: ${srcCol.defaultValue ?? 'none'} -> ${tgtCol.defaultValue ?? 'none'}`);
        }
        if (srcCol.isIdentity !== tgtCol.isIdentity) {
          changes.push(`Identity: ${srcCol.isIdentity ? 'yes' : 'no'} -> ${tgtCol.isIdentity ? 'yes' : 'no'}`);
        }

        if (changes.length > 0) {
          colDiffs.push({
            kind: 'modified',
            columnName: tgtCol.name,
            source: srcCol,
            target: tgtCol,
            changes,
          });
          alterModifyColStatements.push(buildAlterColumnSql(tblRef, srcCol, tgtCol, dialect));
        }
      }
    }

    for (const [colKey, srcCol] of srcCols.entries()) {
      if (!tgtCols.has(colKey)) {
        hasDestructiveChanges = true;
        colDiffs.push({
          kind: 'removed',
          columnName: srcCol.name,
          source: srcCol,
          changes: [`Removed (${srcCol.fullType})`],
        });
        const stmt = `ALTER TABLE ${tblRef} DROP COLUMN ${quoteIdent(srcCol.name, dialect)};`;
        if (includeDrops) {
          dropColStatements.push(`-- WARNING: Destructive change — data in ${srcCol.name} will be lost\n${stmt}`);
        } else {
          dropColStatements.push(`-- Skipped destructive drop:\n-- ${stmt}`);
        }
      }
    }

    const pkDiff = comparePrimaryKeys(srcTable.primaryKey, tgtTable.primaryKey);
    if (pkDiff) {
      if (pkDiff.kind === 'removed' || pkDiff.kind === 'modified') {
        const pkName = srcTable.primaryKey?.name || `PK_${srcTable.name}`;
        dropPkStatements.push(buildDropPkSql(tblRef, pkName, dialect));
      }
      if (pkDiff.kind === 'added' || pkDiff.kind === 'modified') {
        if (tgtTable.primaryKey) {
          addPkStatements.push(
            dialect === 'sqlite'
              ? `-- Note: SQLite requires table rebuild to add PRIMARY KEY on ${tgtTable.name}`
              : `ALTER TABLE ${tblRef} ADD ${formatPkConstraint(tgtTable, tgtTable.primaryKey, dialect)};`,
          );
        }
      }
    }

    const fkCompare = compareForeignKeys(srcTable.foreignKeys, tgtTable.foreignKeys);
    for (const fk of fkCompare.toDrop) {
      const fkName = fk.name || `FK_${srcTable.name}_${fk.columns.join('_')}`;
      dropFkStatements.push(buildDropFkSql(tblRef, fkName, dialect));
    }
    for (const fk of fkCompare.toAdd) {
      addFkStatements.push(
        dialect === 'sqlite'
          ? `-- Note: SQLite requires table rebuild to add FK (${fk.columns.join(', ')} -> ${fk.referencedTable})`
          : `ALTER TABLE ${tblRef} ADD ${formatFkConstraint(tgtTable, fk, dialect)};`,
      );
    }

    if (colDiffs.length > 0 || pkDiff || fkCompare.diffs.length > 0) {
      modifiedTablesCount++;
      tableDiffs.push({
        kind: 'modified',
        tableKey: key,
        schema: tgtTable.schema,
        tableName: tgtTable.name,
        source: srcTable,
        target: tgtTable,
        columnDiffs: colDiffs,
        primaryKeyDiff: pkDiff,
        foreignKeyDiffs: fkCompare.diffs,
      });
    }
  }

  const sections: string[] = [];
  const pushSection = (title: string, lines: string[]) => {
    if (lines.length === 0) return;
    sections.push(`-- ${title}\n${lines.join('\n')}`);
  };

  pushSection('1. Drop removed / modified foreign keys', dropFkStatements);
  pushSection('2. Drop removed / modified primary keys', dropPkStatements);
  pushSection('3. Create new tables', createTableStatements);
  pushSection('4. Add new columns', alterAddColStatements);
  pushSection('5. Alter modified columns', alterModifyColStatements);
  pushSection('6. Add primary keys', addPkStatements);
  pushSection('7. Add foreign keys', addFkStatements);
  pushSection('8. Drop removed columns', dropColStatements);
  pushSection('9. Drop removed tables', dropTableStatements);

  let migrationScript = '';
  if (sections.length === 0) {
    migrationScript = '-- Schemas are identical. No migration statements generated.';
  } else {
    const header = `-- Generated SQL Schema Migration (${dialect.toUpperCase()})\n-- Review carefully before executing against a live database.\n`;
    const body = sections.join('\n\n');
    if (wrapInTransaction) {
      const beginTx = dialect === 'tsql' ? 'BEGIN TRANSACTION;' : 'BEGIN;';
      const commitTx = dialect === 'tsql' ? 'COMMIT TRANSACTION;' : 'COMMIT;';
      migrationScript = `${header}\n${beginTx}\n\n${body}\n\n${commitTx}\n`;
    } else {
      migrationScript = `${header}\n${body}\n`;
    }
  }

  return {
    dialect,
    tableDiffs,
    addedTablesCount,
    removedTablesCount,
    modifiedTablesCount,
    sourceDiagnostics: sourceParsed.diagnostics,
    targetDiagnostics: targetParsed.diagnostics,
    migrationScript,
    hasDestructiveChanges,
  };
}

function buildAlterColumnSql(
  tblRef: string,
  srcCol: ParsedColumn,
  tgtCol: ParsedColumn,
  dialect: MigrationDialect,
): string {
  const colIdent = quoteIdent(tgtCol.name, dialect);
  if (dialect === 'tsql') {
    return `ALTER TABLE ${tblRef} ALTER COLUMN ${colIdent} ${tgtCol.fullType} ${tgtCol.nullable ? 'NULL' : 'NOT NULL'};`;
  }
  if (dialect === 'mysql') {
    return `ALTER TABLE ${tblRef} MODIFY COLUMN ${formatColumnSpec(tgtCol, dialect)};`;
  }
  if (dialect === 'postgres') {
    const stmts: string[] = [];
    if (normalizeType(srcCol) !== normalizeType(tgtCol)) {
      stmts.push(`ALTER TABLE ${tblRef} ALTER COLUMN ${colIdent} TYPE ${tgtCol.fullType};`);
    }
    if (srcCol.nullable !== tgtCol.nullable) {
      stmts.push(
        `ALTER TABLE ${tblRef} ALTER COLUMN ${colIdent} ${tgtCol.nullable ? 'DROP NOT NULL' : 'SET NOT NULL'};`,
      );
    }
    if (normalizeDefault(srcCol.defaultValue) !== normalizeDefault(tgtCol.defaultValue)) {
      stmts.push(
        tgtCol.defaultValue
          ? `ALTER TABLE ${tblRef} ALTER COLUMN ${colIdent} SET DEFAULT ${tgtCol.defaultValue};`
          : `ALTER TABLE ${tblRef} ALTER COLUMN ${colIdent} DROP DEFAULT;`,
      );
    }
    return stmts.join('\n') || `-- Review column ${tgtCol.name} changes manually`;
  }
  return `-- Note: SQLite does not support ALTER COLUMN on ${tblRef}.${colIdent}; rebuild table to apply (${tgtCol.fullType} ${tgtCol.nullable ? 'NULL' : 'NOT NULL'}).`;
}

function buildDropPkSql(tblRef: string, pkName: string, dialect: MigrationDialect): string {
  if (dialect === 'mysql') {
    return `ALTER TABLE ${tblRef} DROP PRIMARY KEY;`;
  }
  if (dialect === 'sqlite') {
    return `-- Note: SQLite requires table rebuild to drop PRIMARY KEY on ${tblRef}`;
  }
  return `ALTER TABLE ${tblRef} DROP CONSTRAINT ${quoteIdent(pkName, dialect)};`;
}

function buildDropFkSql(tblRef: string, fkName: string, dialect: MigrationDialect): string {
  if (dialect === 'mysql') {
    return `ALTER TABLE ${tblRef} DROP FOREIGN KEY ${quoteIdent(fkName, dialect)};`;
  }
  if (dialect === 'sqlite') {
    return `-- Note: SQLite requires table rebuild to drop FOREIGN KEY ${fkName} on ${tblRef}`;
  }
  return `ALTER TABLE ${tblRef} DROP CONSTRAINT ${quoteIdent(fkName, dialect)};`;
}
