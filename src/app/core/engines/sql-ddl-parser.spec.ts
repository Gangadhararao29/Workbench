import { describe, it, expect } from 'vitest';
import { parseSqlDdl, tokenizeSql } from './sql-ddl-parser';

describe('sql-ddl-parser', () => {
  it('tokenizes comments, strings, quoted identifiers, and line/column coordinates', () => {
    const tokens = tokenizeSql(
      "-- line comment\nCREATE TABLE [dbo].[Users] (\n  [Name] NVARCHAR(50) DEFAULT 'O''Brien'\n);",
    );
    expect(tokens.some((t) => t.value === 'Users' && t.line === 2)).toBe(true);
    expect(tokens.some((t) => t.type === 'string' && t.value === "O'Brien")).toBe(true);
  });

  it('parses T-SQL CREATE TABLE with DECIMAL(18,2), IDENTITY, defaults, PK and FK', () => {
    const sql = `
      CREATE TABLE [dbo].[Orders] (
        [Id] INT IDENTITY(1,1) NOT NULL,
        [OrderNumber] NVARCHAR(40) NOT NULL UNIQUE,
        [TotalAmount] DECIMAL(18, 2) NOT NULL DEFAULT (0),
        [CustomerId] INT NOT NULL,
        CONSTRAINT [PK_Orders] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Orders_Customers] FOREIGN KEY ([CustomerId])
          REFERENCES [dbo].[Customers]([Id]) ON DELETE CASCADE
      );
    `;

    const result = parseSqlDdl(sql, 'tsql');
    expect(result.diagnostics).toEqual([]);
    expect(result.tables).toHaveLength(1);

    const table = result.tables[0];
    expect(table.schema).toBe('dbo');
    expect(table.name).toBe('Orders');
    expect(table.columns).toHaveLength(4);

    const idCol = table.columns[0];
    expect(idCol.isIdentity).toBe(true);
    expect(idCol.isPrimaryKey).toBe(true);
    expect(idCol.nullable).toBe(false);

    const totalCol = table.columns[2];
    expect(totalCol.baseType).toBe('DECIMAL');
    expect(totalCol.precision).toBe(18);
    expect(totalCol.scale).toBe(2);
    expect(totalCol.defaultValue).toBe('(0)');

    expect(table.primaryKey).toEqual({
      name: 'PK_Orders',
      columns: ['Id'],
      clustered: true,
    });
    expect(table.foreignKeys).toEqual([
      {
        name: 'FK_Orders_Customers',
        columns: ['CustomerId'],
        referencedSchema: 'dbo',
        referencedTable: 'Customers',
        referencedColumns: ['Id'],
        onDelete: 'CASCADE',
        onUpdate: undefined,
      },
    ]);
  });

  it('parses PostgreSQL DDL with SERIAL, TIMESTAMP WITH TIME ZONE, and inline REFERENCES', () => {
    const sql = `
      CREATE TABLE public.audit_events (
        id BIGSERIAL PRIMARY KEY,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        user_id INT REFERENCES public.users(id) ON DELETE SET NULL
      );
      CREATE INDEX idx_audit_user ON public.audit_events (user_id);
    `;

    const result = parseSqlDdl(sql, 'postgres');
    expect(result.tables).toHaveLength(1);
    const table = result.tables[0];
    expect(table.schema).toBe('public');
    expect(table.columns[0].isIdentity).toBe(true);
    expect(table.columns[0].isPrimaryKey).toBe(true);
    expect(table.columns[2].baseType).toBe('TIMESTAMP WITH TIME ZONE');
    expect(table.foreignKeys[0]).toMatchObject({
      columns: ['user_id'],
      referencedSchema: 'public',
      referencedTable: 'users',
      referencedColumns: ['id'],
      onDelete: 'SET NULL',
    });
    expect(table.indexes).toEqual([
      { name: 'idx_audit_user', columns: ['user_id'], unique: false, clustered: undefined },
    ]);
  });

  it('parses MySQL backtick identifiers, UNSIGNED, AUTO_INCREMENT, and ALTER TABLE FKs', () => {
    const sql = `
      CREATE TABLE \`products\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`category_id\` INT UNSIGNED NOT NULL,
        \`sku\` VARCHAR(64) NOT NULL,
        PRIMARY KEY (\`id\`)
      );
      ALTER TABLE \`products\`
        ADD CONSTRAINT \`fk_products_category\`
        FOREIGN KEY (\`category_id\`) REFERENCES \`categories\`(\`id\`) ON UPDATE CASCADE;
    `;

    const result = parseSqlDdl(sql, 'mysql');
    expect(result.diagnostics).toEqual([]);
    const table = result.tables[0];
    expect(table.columns[0].fullType).toContain('UNSIGNED');
    expect(table.columns[0].isIdentity).toBe(true);
    expect(table.foreignKeys[0]).toMatchObject({
      name: 'fk_products_category',
      columns: ['category_id'],
      referencedTable: 'categories',
      referencedColumns: ['id'],
      onUpdate: 'CASCADE',
    });
  });

  it('explicitly reports unsupported statements and clauses with line/column info', () => {
    const sql = `
      CREATE VIEW dbo.ActiveUsers AS SELECT * FROM dbo.Users;
      CREATE TABLE dbo.Users (
        Id INT PRIMARY KEY,
        DisplayName AS (FirstName + ' ' + LastName) PERSISTED
      );
    `;

    const result = parseSqlDdl(sql, 'tsql');
    expect(result.unsupportedStatements).toHaveLength(1);
    expect(result.diagnostics.length).toBeGreaterThanOrEqual(2);
    expect(result.diagnostics[0].line).toBeGreaterThan(0);
    expect(result.diagnostics[0].message).toContain('Unsupported SQL statement');
  });

  it('reports error diagnostics for unterminated strings, comments, and malformed CREATE TABLE', () => {
    const broken = `
      CREATE TABLE dbo.Broken (
        Id INT PRIMARY KEY,
        Name
    `;
    const res1 = parseSqlDdl(broken, 'tsql');
    expect(res1.diagnostics.some((d) => d.severity === 'error')).toBe(true);

    const unclosedStr = `CREATE TABLE dbo.Users (Id INT DEFAULT 'abc);`;
    const res2 = parseSqlDdl(unclosedStr, 'tsql');
    expect(res2.diagnostics.some((d) => d.severity === 'error' && d.message.includes('Unterminated string'))).toBe(true);

    const negativeDefault = `CREATE TABLE dbo.Users (Id INT PRIMARY KEY, Offset INT NOT NULL DEFAULT -1);`;
    const res3 = parseSqlDdl(negativeDefault, 'tsql');
    expect(res3.diagnostics).toEqual([]);
    expect(res3.tables[0].columns[1].defaultValue).toBe('-1');
  });
});

