import { describe, it, expect } from 'vitest';
import { diffSqlSchemas } from './sql-schema-diff-engine';
import {
  MYSQL_INVENTORY_V1,
  MYSQL_INVENTORY_V2,
  POSTGRES_SAAS_V1,
  POSTGRES_SAAS_V2,
  SQLITE_SYNC_V1,
  SQLITE_SYNC_V2,
  TSQL_ECOMMERCE_V1,
  TSQL_ECOMMERCE_V2,
  UNSUPPORTED_POSTGRES_WITH_VIEWS_AND_TRIGGERS,
} from './sql-ddl-fixtures';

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

  it('compares unique constraints, indexes, and CHECK constraints across dialects', () => {
    const source = `
      CREATE TABLE dbo.Users (
        Id INT PRIMARY KEY,
        Email NVARCHAR(255) NOT NULL UNIQUE,
        Username NVARCHAR(50) NOT NULL,
        Age INT NOT NULL,
        IsActive BIT NOT NULL,
        CONSTRAINT UQ_Users_Username UNIQUE (Username),
        CONSTRAINT CK_Users_Age CHECK (Age >= 18)
      );
      CREATE INDEX IX_Users_Email ON dbo.Users (Email);
      CREATE INDEX IX_Users_Old ON dbo.Users (IsActive);
    `;

    const target = `
      CREATE TABLE dbo.Users (
        Id INT PRIMARY KEY,
        Email NVARCHAR(255) NOT NULL,
        Username NVARCHAR(50) NOT NULL,
        TenantId INT NOT NULL,
        Age INT NOT NULL,
        IsActive BIT NOT NULL,
        CONSTRAINT UQ_Users_Email UNIQUE (Email),
        CONSTRAINT UQ_Users_Username UNIQUE (TenantId, Username),
        CONSTRAINT CK_Users_Age CHECK (Age >= 21),
        CONSTRAINT CK_Users_Tenant CHECK (TenantId > 0)
      );
      CREATE UNIQUE INDEX IX_Users_Email ON dbo.Users (Email) WHERE (IsActive = 1);
      CREATE INDEX IX_Users_Tenant ON dbo.Users (TenantId, Username);
    `;

    const tsql = diffSqlSchemas(source, target, { dialect: 'tsql' });
    expect(tsql.hasErrors).toBe(false);
    expect(tsql.migrationBlocked).toBe(false);

    const diff = tsql.tableDiffs[0];
    // Inline UNIQUE on Email matched CONSTRAINT UQ_Users_Email UNIQUE (Email) -> no diff!
    expect(diff.uniqueConstraintDiffs.map((u) => `${u.kind}:${u.label}`)).toEqual([
      'modified:UQ_Users_Username',
    ]);
    expect(diff.checkConstraintDiffs.map((c) => `${c.kind}:${c.label}`)).toEqual([
      'modified:CK_Users_Age',
      'added:CK_Users_Tenant',
    ]);
    expect(diff.indexDiffs.map((i) => `${i.kind}:${i.label}`)).toEqual([
      'modified:IX_Users_Email',
      'removed:IX_Users_Old',
      'added:IX_Users_Tenant',
    ]);

    expect(tsql.migrationScript).toContain('DROP INDEX [IX_Users_Old] ON [dbo].[Users];');
    expect(tsql.migrationScript).toContain('DROP INDEX [IX_Users_Email] ON [dbo].[Users];');
    expect(tsql.migrationScript).toContain('ALTER TABLE [dbo].[Users] DROP CONSTRAINT [UQ_Users_Username];');
    expect(tsql.migrationScript).toContain('ALTER TABLE [dbo].[Users] DROP CONSTRAINT [CK_Users_Age];');
    expect(tsql.migrationScript).toContain('ALTER TABLE [dbo].[Users] ADD CONSTRAINT [UQ_Users_Username] UNIQUE ([TenantId], [Username]);');
    expect(tsql.migrationScript).toContain('ALTER TABLE [dbo].[Users] ADD CONSTRAINT [CK_Users_Age] CHECK (Age >= 21);');
    expect(tsql.migrationScript).toContain('ALTER TABLE [dbo].[Users] ADD CONSTRAINT [CK_Users_Tenant] CHECK (TenantId > 0);');
    expect(tsql.migrationScript).toContain('CREATE UNIQUE INDEX [IX_Users_Email] ON [dbo].[Users] ([Email]) WHERE (IsActive = 1);');
    expect(tsql.migrationScript).toContain('CREATE INDEX [IX_Users_Tenant] ON [dbo].[Users] ([TenantId], [Username]);');

    const pg = diffSqlSchemas(source, target, { dialect: 'postgres' });
    expect(pg.migrationScript).toContain('DROP INDEX IF EXISTS "dbo"."IX_Users_Old";');

    const mysql = diffSqlSchemas(source, target, { dialect: 'mysql' });
    expect(mysql.migrationScript).toContain('ALTER TABLE `Users` DROP INDEX `UQ_Users_Username`;');
    expect(mysql.migrationScript).toContain('ALTER TABLE `Users` DROP CHECK `CK_Users_Age`;');
  });

  it('normalizes equivalent CHECK expressions to avoid spurious diffs while keeping string literal case', () => {
    const source = `CREATE TABLE dbo.T (Id INT PRIMARY KEY, Status VARCHAR(20) NOT NULL CHECK ((Status IN ('Active', 'Pending'))));`;
    const target = `CREATE TABLE dbo.T (Id INT PRIMARY KEY, Status VARCHAR(20) NOT NULL, CONSTRAINT CK_Status CHECK ([status] in ('Active', 'Pending')));`;

    const same = diffSqlSchemas(source, target, { dialect: 'tsql' });
    expect(same.tableDiffs).toEqual([]);

    const differentCaseLiteral = `CREATE TABLE dbo.T (Id INT PRIMARY KEY, Status VARCHAR(20) NOT NULL, CONSTRAINT CK_Status CHECK (Status IN ('ACTIVE', 'Pending')));`;
    const changed = diffSqlSchemas(source, differentCaseLiteral, { dialect: 'tsql' });
    expect(changed.tableDiffs).toHaveLength(1);
    expect(changed.tableDiffs[0].checkConstraintDiffs).toHaveLength(2);
  });

  it('blocks migration generation when unsupported statements could cause an incomplete result', () => {
    const valid = `CREATE TABLE public.accounts (id SERIAL PRIMARY KEY, balance NUMERIC(12, 2) NOT NULL DEFAULT 0);`;
    const blocked = diffSqlSchemas(valid, UNSUPPORTED_POSTGRES_WITH_VIEWS_AND_TRIGGERS, { dialect: 'postgres' });
    expect(blocked.hasErrors).toBe(false);
    expect(blocked.migrationBlocked).toBe(true);
    expect(blocked.targetUnsupportedStatements).toHaveLength(2);
    expect(blocked.migrationScript).toContain('Migration generation blocked');
    expect(blocked.migrationScript).toContain('CREATE VIEW');
    expect(blocked.migrationScript).not.toContain('BEGIN;');

    const alterDropSource = `
      CREATE TABLE dbo.Users (Id INT PRIMARY KEY, Name NVARCHAR(50) NOT NULL, OldCol INT NULL);
      ALTER TABLE dbo.Users DROP COLUMN OldCol;
    `;
    const alterBlocked = diffSqlSchemas(alterDropSource, `CREATE TABLE dbo.Users (Id INT PRIMARY KEY, Name NVARCHAR(50) NOT NULL);`, {
      dialect: 'tsql',
    });
    expect(alterBlocked.migrationBlocked).toBe(true);
    expect(alterBlocked.migrationScript).toContain('Migration generation blocked');

    const partitionSource = `CREATE TABLE public.events (id INT NOT NULL, created_at DATE NOT NULL) PARTITION BY RANGE (created_at);`;
    const partitionBlocked = diffSqlSchemas(partitionSource, '', { dialect: 'postgres' });
    expect(partitionBlocked.migrationBlocked).toBe(true);
    expect(partitionBlocked.migrationScript).toContain('Migration generation blocked');
  });

  it('uses native SQLite ALTER/INDEX when possible and generates full SQLite table rebuilds when required', () => {
    const simpleSrc = `
      CREATE TABLE "items" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        "name" TEXT NOT NULL
      );
      CREATE INDEX "idx_items_name" ON "items" ("name");
    `;
    const simpleTgt = `
      CREATE TABLE "items" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        "name" TEXT NOT NULL,
        "notes" TEXT NULL
      );
      CREATE INDEX "idx_items_notes" ON "items" ("notes");
    `;

    const simpleRes = diffSqlSchemas(simpleSrc, simpleTgt, { dialect: 'sqlite' });
    expect(simpleRes.migrationBlocked).toBe(false);
    expect(simpleRes.migrationScript).toContain('ALTER TABLE "items" ADD COLUMN "notes" TEXT NULL;');
    expect(simpleRes.migrationScript).toContain('DROP INDEX IF EXISTS "idx_items_name";');
    expect(simpleRes.migrationScript).toContain('CREATE INDEX "idx_items_notes" ON "items" ("notes");');
    expect(simpleRes.migrationScript).not.toContain('_mig_new_');

    const rebuildTgt = `
      CREATE TABLE "items" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        "name" TEXT NOT NULL UNIQUE,
        "notes" TEXT NOT NULL DEFAULT 'none',
        CONSTRAINT "ck_items_name" CHECK (length("name") > 0)
      );
      CREATE INDEX "idx_items_name" ON "items" ("name");
    `;
    const rebuildRes = diffSqlSchemas(simpleSrc, rebuildTgt, { dialect: 'sqlite' });
    expect(rebuildRes.migrationBlocked).toBe(false);
    expect(rebuildRes.migrationScript).toContain('PRAGMA foreign_keys = OFF;');
    expect(rebuildRes.migrationScript).toContain('CREATE TABLE "_mig_new_items"');
    expect(rebuildRes.migrationScript).toContain('INSERT INTO "_mig_new_items" ("id", "name")');
    expect(rebuildRes.migrationScript).toContain('SELECT "id", "name" FROM "items";');
    expect(rebuildRes.migrationScript).toContain('DROP TABLE "items";');
    expect(rebuildRes.migrationScript).toContain('ALTER TABLE "_mig_new_items" RENAME TO "items";');
    expect(rebuildRes.migrationScript).toContain('CREATE INDEX "idx_items_name" ON "items" ("name");');
    expect(rebuildRes.migrationScript).toContain('PRAGMA foreign_key_check;');
    expect(rebuildRes.migrationScript).toContain('PRAGMA foreign_keys = ON;');
  });

  it('diffs real-world T-SQL, PostgreSQL, MySQL, and SQLite fixtures end-to-end without blocking', () => {
    const tsql = diffSqlSchemas(TSQL_ECOMMERCE_V1, TSQL_ECOMMERCE_V2, {
      dialect: 'tsql',
      includeDrops: true,
    });
    expect(tsql.hasErrors).toBe(false);
    expect(tsql.migrationBlocked).toBe(false);
    expect(tsql.addedTablesCount).toBe(1);
    expect(tsql.removedTablesCount).toBe(1);
    expect(tsql.modifiedTablesCount).toBe(2);
    expect(tsql.migrationScript).toContain('CREATE TABLE [dbo].[Invoices]');
    expect(tsql.migrationScript).toContain('DROP TABLE [dbo].[LegacyAuditLog];');
    expect(tsql.migrationScript).toContain('DROP INDEX [IX_Orders_CustomerId] ON [dbo].[Orders];');
    expect(tsql.migrationScript).toContain('CREATE NONCLUSTERED INDEX [IX_Orders_CustomerId]');
    expect(tsql.migrationScript).toContain('INCLUDE ([OrderNumber], [TotalAmount], [CurrencyCode])');

    const pg = diffSqlSchemas(POSTGRES_SAAS_V1, POSTGRES_SAAS_V2, { dialect: 'postgres' });
    expect(pg.hasErrors).toBe(false);
    expect(pg.migrationBlocked).toBe(false);
    expect(pg.addedTablesCount).toBe(1);
    expect(pg.modifiedTablesCount).toBe(1);
    expect(pg.migrationScript).toContain('CREATE TABLE "public"."api_keys"');
    expect(pg.migrationScript).toContain('ADD COLUMN "tags" TEXT[] NULL');
    expect(pg.migrationScript).toContain('CREATE INDEX "idx_organizations_created_desc" ON "public"."organizations" USING btree ("created_at" DESC);');

    const mysql = diffSqlSchemas(MYSQL_INVENTORY_V1, MYSQL_INVENTORY_V2, { dialect: 'mysql' });
    expect(mysql.hasErrors).toBe(false);
    expect(mysql.migrationBlocked).toBe(false);
    expect(mysql.modifiedTablesCount).toBe(2);
    expect(mysql.migrationScript).toContain('DROP INDEX `idx_products_status` ON `products`;');
    expect(mysql.migrationScript).toContain('CREATE INDEX `idx_products_cat_status` ON `products` (`category_id`, `status`);');
    expect(mysql.migrationScript).toContain('DROP CHECK `ck_products_price`;');

    const sqlite = diffSqlSchemas(SQLITE_SYNC_V1, SQLITE_SYNC_V2, { dialect: 'sqlite' });
    expect(sqlite.hasErrors).toBe(false);
    expect(sqlite.migrationBlocked).toBe(false);
    expect(sqlite.modifiedTablesCount).toBe(2);
    expect(sqlite.migrationScript).toContain('CREATE TABLE "_mig_new_workspaces"');
    expect(sqlite.migrationScript).toContain('ALTER TABLE "notes" ADD COLUMN "synced_at" TEXT NULL;');
    expect(sqlite.migrationScript).toContain('DROP INDEX IF EXISTS "idx_notes_workspace";');
    expect(sqlite.migrationScript).toContain('CREATE INDEX "idx_notes_workspace_archived" ON "notes" ("workspace_id", "is_archived");');
  });
});

