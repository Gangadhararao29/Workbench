import { describe, it, expect } from 'vitest';
import { diffSqlSchemas } from './sql-schema-diff-engine';

describe('sql-schema-diff-engine', () => {
  it('detects added, removed, and modified tables, columns, PKs, and FKs', () => {
    const sourceDdl = `
      CREATE TABLE dbo.Customers (
        Id INT IDENTITY(1,1) NOT NULL,
        Name NVARCHAR(100) NOT NULL,
        LegacyCode VARCHAR(20) NULL,
        CONSTRAINT PK_Customers PRIMARY KEY (Id)
      );
      CREATE TABLE dbo.TempAudit (
        Id INT PRIMARY KEY
      );
    `;

    const targetDdl = `
      CREATE TABLE dbo.Customers (
        Id INT IDENTITY(1,1) NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        Email NVARCHAR(255) NOT NULL,
        CountryId INT NOT NULL,
        CONSTRAINT PK_Customers PRIMARY KEY (Id),
        CONSTRAINT FK_Customers_Countries FOREIGN KEY (CountryId) REFERENCES dbo.Countries(Id) ON DELETE CASCADE
      );
      CREATE TABLE dbo.Countries (
        Id INT PRIMARY KEY,
        Code CHAR(2) NOT NULL
      );
    `;

    const result = diffSqlSchemas(sourceDdl, targetDdl, { dialect: 'tsql', includeDrops: true });
    expect(result.hasErrors).toBe(false);
    expect(result.addedTablesCount).toBe(1);
    expect(result.removedTablesCount).toBe(1);
    expect(result.modifiedTablesCount).toBe(1);
    expect(result.hasDestructiveChanges).toBe(true);

    const customersDiff = result.tableDiffs.find((t) => t.tableName === 'Customers');
    expect(customersDiff?.kind).toBe('modified');
    expect(customersDiff?.columnDiffs.map((c) => `${c.kind}:${c.columnName}`)).toEqual([
      'modified:Name',
      'added:Email',
      'added:CountryId',
      'removed:LegacyCode',
    ]);
    expect(customersDiff?.foreignKeyDiffs).toHaveLength(1);
    expect(customersDiff?.foreignKeyDiffs[0].kind).toBe('added');

    expect(result.migrationScript).toContain('CREATE TABLE [dbo].[Countries]');
    expect(result.migrationScript).toContain('ALTER TABLE [dbo].[Customers] ADD [Email] NVARCHAR(255) NOT NULL');
    expect(result.migrationScript).toContain('ALTER TABLE [dbo].[Customers] ALTER COLUMN [Name] NVARCHAR(200) NOT NULL');
    expect(result.migrationScript).toContain('ADD CONSTRAINT [FK_Customers_Countries] FOREIGN KEY');
    expect(result.migrationScript).toContain('DROP TABLE [dbo].[TempAudit];');
    expect(result.migrationScript).toContain('BEGIN TRANSACTION;');
  });

  it('detects primary key changes and generates PostgreSQL migration syntax', () => {
    const source = `
      CREATE TABLE public.items (
        id INT NOT NULL,
        tenant_id INT NOT NULL,
        title VARCHAR(50) NULL,
        CONSTRAINT pk_items PRIMARY KEY (id)
      );
    `;
    const target = `
      CREATE TABLE public.items (
        id INT NOT NULL,
        tenant_id INT NOT NULL,
        title VARCHAR(120) NOT NULL,
        CONSTRAINT pk_items PRIMARY KEY (tenant_id, id)
      );
    `;

    const result = diffSqlSchemas(source, target, { dialect: 'postgres' });
    const diff = result.tableDiffs[0];
    expect(diff.primaryKeyDiff?.kind).toBe('modified');
    expect(result.migrationScript).toContain('DROP CONSTRAINT "pk_items"');
    expect(result.migrationScript).toContain('ALTER COLUMN "title" TYPE VARCHAR(120)');
    expect(result.migrationScript).toContain('ALTER COLUMN "title" SET NOT NULL');
    expect(result.migrationScript).toContain('ADD CONSTRAINT "pk_items" PRIMARY KEY ("tenant_id", "id")');
  });

  it('reports identical schemas cleanly without wrapping an empty transaction', () => {
    const ddl = `CREATE TABLE dbo.Users (Id INT PRIMARY KEY, Name NVARCHAR(50) NOT NULL);`;
    const result = diffSqlSchemas(ddl, ddl, { dialect: 'tsql' });
    expect(result.hasErrors).toBe(false);
    expect(result.tableDiffs).toHaveLength(0);
    expect(result.migrationScript).toContain('Schemas are identical');
  });

  it('disables DROP statements by default', () => {
    const source = `
      CREATE TABLE dbo.Users (Id INT PRIMARY KEY, OldCol VARCHAR(20) NULL);
      CREATE TABLE dbo.ObsoleteLog (Id INT PRIMARY KEY);
    `;
    const target = `CREATE TABLE dbo.Users (Id INT PRIMARY KEY);`;

    const result = diffSqlSchemas(source, target, { dialect: 'tsql' });
    expect(result.hasDestructiveChanges).toBe(true);
    expect(result.migrationScript).toContain('-- Skipped destructive drop');
    expect(result.migrationScript).not.toMatch(/^\s*DROP TABLE\b/m);
    expect(result.migrationScript).not.toMatch(/^\s*ALTER TABLE .* DROP COLUMN\b/m);
  });

  it('blocks migration generation when schema parsing has errors', () => {
    const validSource = `CREATE TABLE dbo.Users (Id INT PRIMARY KEY);`;
    const brokenTarget = `CREATE TABLE dbo.Users (Id INT PRIMARY KEY, Name`;

    const result = diffSqlSchemas(validSource, brokenTarget, { dialect: 'tsql' });
    expect(result.hasErrors).toBe(true);
    expect(result.tableDiffs).toEqual([]);
    expect(result.migrationScript).toContain('Migration generation blocked');
    expect(result.migrationScript).not.toMatch(/^\s*CREATE TABLE\b/m);
    expect(result.migrationScript).not.toContain('BEGIN TRANSACTION');
  });

  it('orders added tables parent-first and removed tables child-first, and inlines SQLite FKs', () => {
    const childBeforeParent = `
      CREATE TABLE Orders (
        Id INTEGER NOT NULL,
        CustomerId INTEGER NOT NULL,
        CONSTRAINT PK_Orders PRIMARY KEY (Id),
        CONSTRAINT FK_Orders_Customers FOREIGN KEY (CustomerId) REFERENCES Customers(Id)
      );
      CREATE TABLE Customers (
        Id INTEGER NOT NULL,
        Name TEXT NOT NULL,
        CONSTRAINT PK_Customers PRIMARY KEY (Id)
      );
    `;

    const createSqlite = diffSqlSchemas('', childBeforeParent, { dialect: 'sqlite' });
    const createCustIdx = createSqlite.migrationScript.indexOf('CREATE TABLE "Customers"');
    const createOrdIdx = createSqlite.migrationScript.indexOf('CREATE TABLE "Orders"');
    expect(createCustIdx).toBeGreaterThan(-1);
    expect(createOrdIdx).toBeGreaterThan(createCustIdx);
    expect(createSqlite.migrationScript).toContain('CONSTRAINT "FK_Orders_Customers" FOREIGN KEY ("CustomerId") REFERENCES "Customers" ("Id")');

    const dropTsql = diffSqlSchemas(childBeforeParent, '', { dialect: 'tsql', includeDrops: true });
    const dropOrdIdx = dropTsql.migrationScript.indexOf('DROP TABLE [Orders]');
    const dropCustIdx = dropTsql.migrationScript.indexOf('DROP TABLE [Customers]');
    expect(dropOrdIdx).toBeGreaterThan(-1);
    expect(dropCustIdx).toBeGreaterThan(dropOrdIdx);
  });

  it('generates T-SQL default constraint updates and warns on identity alterations', () => {
    const source = `
      CREATE TABLE dbo.Settings (
        Id INT NOT NULL,
        Retries INT NOT NULL DEFAULT (3),
        CONSTRAINT PK_Settings PRIMARY KEY (Id)
      );
    `;
    const target = `
      CREATE TABLE dbo.Settings (
        Id INT IDENTITY(1,1) NOT NULL,
        Retries INT NOT NULL DEFAULT (5),
        CONSTRAINT PK_Settings PRIMARY KEY (Id)
      );
    `;

    const result = diffSqlSchemas(source, target, { dialect: 'tsql' });
    expect(result.migrationScript).toContain('sys.default_constraints');
    expect(result.migrationScript).toContain('ADD CONSTRAINT [DF_Settings_Retries] DEFAULT (5) FOR [Retries]');
    expect(result.migrationScript).toContain('SQL Server does not support altering IDENTITY');
  });

  it('generates PostgreSQL identity alterations and MySQL START TRANSACTION', () => {
    const source = `CREATE TABLE items (id INT NOT NULL, PRIMARY KEY (id));`;
    const target = `CREATE TABLE items (id INT NOT NULL GENERATED BY DEFAULT AS IDENTITY, PRIMARY KEY (id));`;

    const pgResult = diffSqlSchemas(source, target, { dialect: 'postgres' });
    expect(pgResult.migrationScript).toContain('ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY');

    const mysqlResult = diffSqlSchemas(source, target, { dialect: 'mysql' });
    expect(mysqlResult.migrationScript).toContain('START TRANSACTION;');
    expect(mysqlResult.migrationScript).toContain('MODIFY COLUMN `id` INT AUTO_INCREMENT NOT NULL');
  });
});

