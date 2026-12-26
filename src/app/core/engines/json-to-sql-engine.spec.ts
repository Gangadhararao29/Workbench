import { describe, expect, it } from 'vitest';
import {
  buildRawSqlFromJson,
  formatJsonValueToSql,
  formatSqlTableName,
  generateSqlFromJson,
  mergeJsonSqlColumns,
  parseJsonForSql,
} from './json-to-sql-engine';

describe('json-to-sql-engine', () => {
  describe('parseJsonForSql', () => {
    it('parses a single JSON object into 1 record and infers column types', () => {
      const parsed = parseJsonForSql(
        JSON.stringify({
          id: 1,
          name: 'Ada',
          active: true,
          score: 98.5,
          createdAt: '2026-04-12T10:00:00Z',
          meta: { role: 'admin' },
          note: null,
        }),
      );

      expect(parsed.error).toBeNull();
      expect(parsed.records).toHaveLength(1);
      expect(parsed.columns.map((c) => [c.name, c.inferredType])).toEqual([
        ['id', 'INT'],
        ['name', 'VARCHAR'],
        ['active', 'BIT'],
        ['score', 'DECIMAL'],
        ['createdAt', 'DATETIME'],
        ['meta', 'JSON'],
        ['note', 'NULL'],
      ]);

      const idCol = parsed.columns.find((c) => c.name === 'id')!;
      const nameCol = parsed.columns.find((c) => c.name === 'name')!;
      expect(idCol.selectedInInsert).toBe(true);
      expect(idCol.selectedInSet).toBe(false);
      expect(idCol.selectedInWhere).toBe(true);
      expect(nameCol.selectedInInsert).toBe(true);
      expect(nameCol.selectedInSet).toBe(true);
      expect(nameCol.selectedInWhere).toBe(false);
    });

    it('parses an array of heterogeneous objects and collects all keys in order', () => {
      const parsed = parseJsonForSql(
        JSON.stringify([
          { tenantId: 10, userId: 1, name: 'Ada' },
          { tenantId: 10, userId: 2, email: 'grace@example.com' },
        ]),
      );

      expect(parsed.error).toBeNull();
      expect(parsed.records).toHaveLength(2);
      expect(parsed.columns.map((c) => c.name)).toEqual([
        'tenantId',
        'userId',
        'name',
        'email',
      ]);
      // Suffix Id column defaults to WHERE key when exact id is absent
      expect(parsed.columns[0].selectedInWhere).toBe(true);
    });

    it('reports clear validation errors for invalid JSON, empty arrays, and non-object items', () => {
      expect(parseJsonForSql('').error).toBeNull();
      expect(parseJsonForSql('{ broken').error).toBeTruthy();
      expect(parseJsonForSql('[]').error).toContain('empty');
      expect(parseJsonForSql('[1, 2, 3]').error).toContain('JSON object');
      expect(parseJsonForSql('"hello"').error).toContain('object or an array');
      expect(parseJsonForSql('[{}]').error).toContain('any properties');
    });

    it('merges previous column selections when JSON values change', () => {
      const first = parseJsonForSql('[{"id":1,"name":"Ada","role":"admin"}]');
      first.columns[0].selectedInInsert = false;
      first.columns[1].selectedInWhere = true;

      const updated = parseJsonForSql('[{"id":2,"name":"Grace","role":"user","active":true}]');
      const merged = mergeJsonSqlColumns(updated.columns, first.columns);

      expect(merged[0].selectedInInsert).toBe(false);
      expect(merged[1].selectedInWhere).toBe(true);
      expect(merged[3].name).toBe('active');
      expect(merged[3].selectedInInsert).toBe(true);
    });
  });

  describe('SQL formatting helpers', () => {
    it('formats table names and literals per dialect', () => {
      expect(formatSqlTableName('dbo.Users', 'tsql', true)).toBe('[dbo].[Users]');
      expect(formatSqlTableName('[dbo].[Users]', 'postgres', true)).toBe('"dbo"."Users"');
      expect(formatSqlTableName('users', 'mysql', true)).toBe('`users`');
      expect(formatSqlTableName('dbo.Users', 'tsql', false)).toBe('dbo.Users');

      expect(formatJsonValueToSql(null, 'tsql')).toBe('NULL');
      expect(formatJsonValueToSql(true, 'tsql')).toBe('1');
      expect(formatJsonValueToSql(true, 'postgres')).toBe('TRUE');
      expect(formatJsonValueToSql(false, 'postgres')).toBe('FALSE');
      expect(formatJsonValueToSql(42.5, 'sqlite')).toBe('42.5');
      expect(formatJsonValueToSql("O'Reilly", 'tsql')).toBe("N'O''Reilly'");
      expect(formatJsonValueToSql('東京', 'tsql')).toBe("N'東京'");
      expect(formatJsonValueToSql('C:\\docs', 'mysql')).toBe(String.raw`'C:\\docs'`);
      expect(formatJsonValueToSql({ a: 1 }, 'postgres')).toBe('\'{"a":1}\'');
    });
  });

  describe('INSERT, UPDATE, and UPSERT SQL generation', () => {
    it('generates multi-row INSERT across dialects and handles missing keys as NULL', () => {
      const parsed = parseJsonForSql(
        JSON.stringify([
          { id: 1, name: 'Ada', active: true },
          { id: 2, name: 'Grace', note: 'VIP' },
        ]),
      );

      const tsql = buildRawSqlFromJson(parsed.records, {
        tableName: 'dbo.Users',
        dialect: 'tsql',
        tab: 'insert',
        columns: parsed.columns,
      });
      expect(tsql).toContain('INSERT INTO [dbo].[Users]');
      expect(tsql).toContain("(1, N'Ada', 1, NULL)");
      expect(tsql).toContain("(2, N'Grace', NULL, N'VIP')");

      const pg = buildRawSqlFromJson(parsed.records, {
        tableName: 'public.users',
        dialect: 'postgres',
        tab: 'insert',
        columns: parsed.columns,
        insertGuard: 'if_not_exists',
      });
      expect(pg).toContain('INSERT INTO "public"."users"');
      expect(pg).toContain('ON CONFLICT ("id") DO NOTHING');
    });

    it('supports independent SET and WHERE selections with composite WHERE and NULL matching in UPDATE', () => {
      const parsed = parseJsonForSql(
        JSON.stringify([
          { tenantId: 10, userId: 1, role: 'Admin', status: 'Active' },
          { tenantId: 10, userId: null, role: 'Guest', status: 'Pending' },
        ]),
      );

      // Select composite WHERE: tenantId + userId; SET: role + status (and even tenantId independently!)
      const cols = parsed.columns.map((c) => ({
        ...c,
        selectedInSet: c.name === 'role' || c.name === 'status',
        selectedInWhere: c.name === 'tenantId' || c.name === 'userId',
      }));

      const sql = buildRawSqlFromJson(parsed.records, {
        tableName: 'UserRoles',
        dialect: 'tsql',
        tab: 'update',
        columns: cols,
      });

      expect(sql).toContain("SET\n    [role] = N'Admin',\n    [status] = N'Active'\nWHERE [tenantId] = 10\n  AND [userId] = 1;");
      expect(sql).toContain('WHERE [tenantId] = 10\n  AND [userId] IS NULL;');

      // Block UPDATE if no WHERE column is checked
      const noWhereCols = cols.map((c) => ({ ...c, selectedInWhere: false }));
      const blocked = buildRawSqlFromJson(parsed.records, {
        tableName: 'UserRoles',
        dialect: 'tsql',
        tab: 'update',
        columns: noWhereCols,
      });
      expect(blocked).toContain('BLOCKED');
    });

    it('generates dialect-specific UPSERT for T-SQL (IF EXISTS & MERGE), Postgres, MySQL, and SQLite', () => {
      const parsed = parseJsonForSql(
        JSON.stringify([
          { tenantId: 10, userId: 1, role: 'Admin' },
          { tenantId: 10, userId: 2, role: 'Editor' },
        ]),
      );
      const cols = parsed.columns.map((c) => ({
        ...c,
        selectedInInsert: true,
        selectedInSet: c.name === 'role',
        selectedInWhere: c.name === 'tenantId' || c.name === 'userId',
      }));

      const tsqlIfExists = buildRawSqlFromJson(parsed.records, {
        tableName: 'dbo.Members',
        dialect: 'tsql',
        tab: 'upsert',
        columns: cols,
        upsertStrategy: 'if_exists',
      });
      expect(tsqlIfExists).toContain('IF EXISTS (');
      expect(tsqlIfExists).toContain('[tenantId] = 10 AND [userId] = 1');
      expect(tsqlIfExists).toContain('ELSE');

      const tsqlMerge = buildRawSqlFromJson(parsed.records, {
        tableName: 'dbo.Members',
        dialect: 'tsql',
        tab: 'upsert',
        columns: cols,
        upsertStrategy: 'merge',
      });
      expect(tsqlMerge).toContain('MERGE INTO [dbo].[Members] AS Target');
      expect(tsqlMerge).toContain('Target.[tenantId] = Source.[tenantId] AND Target.[userId] = Source.[userId]');
      expect(tsqlMerge).toContain("(10, 1, N'Admin'),");
      expect(tsqlMerge).toContain("(10, 2, N'Editor')");

      const pg = buildRawSqlFromJson(parsed.records, {
        tableName: 'members',
        dialect: 'postgres',
        tab: 'upsert',
        columns: cols,
      });
      expect(pg).toContain('ON CONFLICT ("tenantId", "userId") DO UPDATE SET "role" = EXCLUDED."role"');

      const mysql = buildRawSqlFromJson(parsed.records, {
        tableName: 'members',
        dialect: 'mysql',
        tab: 'upsert',
        columns: cols,
      });
      expect(mysql).toContain('ON DUPLICATE KEY UPDATE `role` = VALUES(`role`)');

      const sqlite = buildRawSqlFromJson(parsed.records, {
        tableName: 'members',
        dialect: 'sqlite',
        tab: 'upsert',
        columns: cols,
      });
      expect(sqlite).toContain('ON CONFLICT ("tenantId", "userId") DO UPDATE SET "role" = EXCLUDED."role"');
    });

    it('formats generated SQL using formatted, compact, and minified modes', () => {
      const parsed = parseJsonForSql('{"id":1,"name":"Ada"}');
      const minified = generateSqlFromJson(parsed.records, {
        tableName: 'Users',
        dialect: 'postgres',
        tab: 'insert',
        columns: parsed.columns,
        outputFormat: 'minified',
      });
      expect(minified).not.toContain('\n');
      expect(minified).toContain('INSERT INTO "Users"');

      const formatted = generateSqlFromJson(parsed.records, {
        tableName: 'Users',
        dialect: 'postgres',
        tab: 'insert',
        columns: parsed.columns,
        outputFormat: 'formatted',
      });
      expect(formatted).toContain('\n');
    });
  });
});
