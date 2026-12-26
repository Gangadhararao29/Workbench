import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { SqlGenerator } from './sql-generator';

describe('SqlGenerator', () => {
  let component: SqlGenerator;
  let fixture: ComponentFixture<SqlGenerator>;
  let instanceService: InstanceService;

  const ddl = `CREATE TABLE dbo.Users (
  Id INT NOT NULL PRIMARY KEY,
  Name VARCHAR(100) NOT NULL,
  Note VARCHAR(200) NULL DEFAULT 'Hello World'
);`;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SqlGenerator] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('sql-generator');
    fixture = TestBed.createComponent(SqlGenerator);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function parseTestDdl(): void {
    component.ddlInput.set(ddl);
    component.parseDdl();
  }

  it('preserves quoted defaults containing spaces', () => {
    parseTestDdl();

    expect(component.columns()[2].defaultValue).toBe("'Hello World'");
    expect(component.columns()[2].sampleValue).toBe('Hello World');
  });

  it('restores a numeric pagination offset from tool defaults', () => {
    expect(component.offsetValue()).toBe(0);
    expect(component.pageSize()).toBe(20);
  });

  it('preserves escaped quotes in SQL string defaults', () => {
    component.ddlInput.set(
      `CREATE TABLE dbo.Users (
        Id INT NOT NULL PRIMARY KEY,
        Name NVARCHAR(100) NOT NULL DEFAULT N'O''Reilly'
      );`,
    );
    component.parseDdl();

    expect(component.columns()[1].sampleValue).toBe("O'Reilly");
    expect(component.insertSql()).toContain("'O''Reilly'");
  });

  it('preserves empty and whitespace-only text values from a single pasted row', () => {
    component.onSsmsInputChange('Id\tName\tNotes\n1\t" Ada "\t');

    const generated = component.insertSql();

    expect(generated).toContain("' Ada '");
    expect(generated).toContain("''");
  });

  it('blocks UPDATE and DELETE when no WHERE key is selected', () => {
    parseTestDdl();
    component.toggleAllWhere(false);

    component.setOutputTab('update');
    expect(component.activeRawSql()).toContain('BLOCKED');

    component.setOutputTab('delete');
    expect(component.activeRawSql()).toContain('BLOCKED');
  });

  it('declares referenced T-SQL variables for SELECT and INSERT', () => {
    parseTestDdl();

    expect(component.activeRawSql()).toContain('DECLARE @Id');
    expect(component.activeRawSql()).toContain('DECLARE @Name');

    component.setOutputTab('insert');
    expect(component.activeRawSql()).toContain('DECLARE @Id');
    expect(component.activeRawSql()).toContain('DECLARE @Name');
  });

  it('uses dialect-specific pagination with numeric bounds', () => {
    parseTestDdl();
    component.includePagination.set(true);
    component.pageSize.set(12);
    component.offsetValue.set(4);

    component.setDialect('tsql');
    expect(component.selectSql()).toContain('OFFSET 4 ROWS\nFETCH NEXT 12 ROWS ONLY');

    component.setDialect('postgres');
    expect(component.selectSql()).toContain('LIMIT 12 OFFSET 4');

    component.pageSize.set(0);
    component.offsetValue.set(-2);
    expect(component.selectSql()).toContain('LIMIT 1 OFFSET 0');
  });

  it('blocks stale SELECT output after clearing or invalidating the active schema input', () => {
    parseTestDdl();
    component.ddlInput.set('');
    component.parseDdl();

    expect(component.columns()).toEqual([]);
    expect(component.tableName()).toBe('');
    expect(component.selectSql()).toContain('BLOCKED');

    component.ddlInput.set(ddl);
    component.parseDdl();
    component.onSsmsInputChange('not a result grid');

    expect(component.columns()).toEqual([]);
    expect(component.selectSql()).toContain('BLOCKED');
  });

  it('sanitizes T-SQL parameter names derived from quoted identifiers', () => {
    component.ddlInput.set(
      'CREATE TABLE dbo.Users ([Id; DROP TABLE dbo.Users;--] INT NOT NULL PRIMARY KEY);',
    );
    component.parseDdl();

    const generated = component.selectSql();

    expect(generated).not.toContain('DECLARE @Id; DROP');
    expect(generated).toMatch(/DECLARE @[A-Za-z_][A-Za-z0-9_]* INT =/);
  });

  it('does not emit invalid Boolean grid values as executable SQL', () => {
    component.onSsmsInputChange('Id\tIsActive\n1\ttrue\n2\t0); DROP TABLE Users;--');

    const generated = component.insertSql();

    expect(generated).toContain('(1),\n    (0)');
    expect(generated).not.toContain('DROP TABLE');
  });

  it('uses range locks and a transaction for T-SQL upserts and guarded inserts', () => {
    parseTestDdl();
    component.guardCondition.set('if_exists_else');

    expect(component.upsertSql()).toContain('WITH (UPDLOCK, HOLDLOCK)');
    expect(component.upsertSql()).toContain('BEGIN TRANSACTION;');
    expect(component.upsertSql()).toContain('COMMIT TRANSACTION;');

    component.guardCondition.set('if_not_exists');
    expect(component.insertSql()).toContain('WITH (UPDLOCK, HOLDLOCK)');
    expect(component.insertSql()).toContain('BEGIN TRANSACTION;');
    expect(component.insertSql()).toContain('COMMIT TRANSACTION;');
  });

  it('generates guarded INSERT syntax for each supported dialect', () => {
    parseTestDdl();
    component.setOutputTab('insert');
    component.guardCondition.set('if_not_exists');

    component.setDialect('tsql');
    expect(component.insertSql()).toContain('IF NOT EXISTS');

    component.setDialect('postgres');
    expect(component.insertSql()).toContain('ON CONFLICT ("Id") DO NOTHING');

    component.setDialect('mysql');
    expect(component.insertSql()).toContain('INSERT IGNORE INTO');

    component.setDialect('sqlite');
    expect(component.insertSql()).toContain('INSERT OR IGNORE INTO');
  });

  it('uses MySQL syntax for default-only inserts and escaped backslashes', () => {
    parseTestDdl();
    component.toggleAllInsert(false);
    component.setDialect('mysql');
    expect(component.insertSql()).toContain('INSERT INTO `Users` () VALUES ();');

    component.onSsmsInputChange('Id,Name\n1,"C:\\docs"');
    expect(component.insertSql()).toContain(String.raw`'C:\\docs'`);
  });

  it('parses quoted CSV fields and escaped quotes without shifting columns', () => {
    component.onSsmsInputChange('Id,Name,Note\n1,"Doe, Jane","He said ""hi"""');

    expect(component.parsedSsmsData().rows).toEqual([['1', 'Doe, Jane', 'He said "hi"']]);
    expect(component.insertSql()).toContain("'Doe, Jane'");
    expect(component.insertSql()).toContain(`'He said "hi"'`);
  });

  it('numbers PostgreSQL parameters sequentially when columns are skipped and includes match key in upsert', () => {
    const identityDdl = `CREATE TABLE dbo.Users (
      Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
      Name VARCHAR(100) NOT NULL,
      Email VARCHAR(200) NOT NULL
    );`;
    component.ddlInput.set(identityDdl);
    component.parseDdl();
    component.setDialect('postgres');
    component.guardCondition.set('none');
    component.setOutputTab('insert');

    expect(component.insertSql()).toMatch(/VALUES\s*\(\s*\$1,\s*\$2\s*\)/);

    component.setOutputTab('upsert');
    expect(component.upsertSql()).toContain('INSERT INTO "Users" ("Id", "Name", "Email")');
    expect(component.upsertSql()).toContain('ON CONFLICT ("Id") DO UPDATE SET');
  });

  it('uses IS NULL in SSMS UPDATE and DELETE when key cell is NULL', () => {
    component.onSsmsInputChange('Id\tName\nNULL\tAda');
    expect(component.updateSql()).toContain('WHERE [Id] IS NULL');
    expect(component.deleteSql()).toContain('WHERE [Id] IS NULL');
  });

  it('generates multi-row SQL across SELECT, INSERT, UPDATE, DELETE, and UPSERT from SSMS paste', () => {
    component.guardCondition.set('none');
    component.onSsmsInputChange('Id\tName\tEmail\n1\tAda\tada@example.com\n2\tGrace\tgrace@example.com');

    expect(component.selectSql()).toContain('WHERE [Id] IN (1, 2)');

    expect(component.insertSql()).toContain("('Ada', 'ada@example.com'),");
    expect(component.insertSql()).toContain("('Grace', 'grace@example.com');");

    const upd = component.updateSql();
    expect(upd).toContain("SET\n    [Name] = 'Ada'");
    expect(upd).toContain('WHERE [Id] = 1;');
    expect(upd).toContain("SET\n    [Name] = 'Grace'");
    expect(upd).toContain('WHERE [Id] = 2;');

    expect(component.deleteSql()).toContain('DELETE FROM [dbo].[Users]\nWHERE [Id] IN (1, 2);');

    component.guardCondition.set('merge');
    const merge = component.upsertSql();
    expect(merge).toContain('USING (\n    VALUES');
    expect(merge).toContain("(1, 'Ada', 'ada@example.com'),");
    expect(merge).toContain("(2, 'Grace', 'grace@example.com')");
  });

  it('supports composite WHERE keys and dialect UPSERT for multi-row SSMS input', () => {
    component.onSsmsInputChange('TenantId\tUserId\tRole\n10\t1\tAdmin\n10\t2\tEditor');
    component.updateColumnValue(1, 'isWhereKey', true);
    component.updateColumnValue(1, 'selectedInUpdate', false);

    expect(component.selectSql()).toContain('([TenantId] = 10 AND [UserId] = 1)');
    expect(component.selectSql()).toContain('([TenantId] = 10 AND [UserId] = 2)');

    expect(component.updateSql()).toContain('WHERE [TenantId] = 10\n  AND [UserId] = 1;');
    expect(component.updateSql()).toContain('WHERE [TenantId] = 10\n  AND [UserId] = 2;');

    expect(component.deleteSql()).toContain('WHERE [TenantId] = 10\n  AND [UserId] = 1;');
    expect(component.deleteSql()).toContain('WHERE [TenantId] = 10\n  AND [UserId] = 2;');

    component.setDialect('postgres');
    const pgUpsert = component.upsertSql();
    expect(pgUpsert).toContain('ON CONFLICT ("TenantId", "UserId") DO UPDATE SET "Role" = EXCLUDED."Role"');
    expect(pgUpsert).toContain("(10, 1, 'Admin'),");
    expect(pgUpsert).toContain("(10, 2, 'Editor')");
  });
});