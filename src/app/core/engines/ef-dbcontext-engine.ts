import { pascalCase, pluralize } from './code-naming';
import {
  generateEfConfiguration,
  parseCSharpEntities,
  type EntityInfo,
} from './ef-configuration-engine';
import { parseSqlDdl } from './sql-ddl-parser';

export type DbContextProvider = 'sqlserver' | 'postgres' | 'mysql' | 'sqlite';
export type DbContextInputMode = 'csharp' | 'sql';

export interface DbContextGeneratorOptions {
  contextName?: string;
  namespace?: string;
  provider?: DbContextProvider;
  inputMode?: DbContextInputMode;
  applyConfigurationsFromAssembly?: boolean;
  includeAuditingInterceptor?: boolean;
  includeSoftDeleteFilter?: boolean;
  includeSchemaPrefix?: string;
}

export interface DbContextGenerationResult {
  dbContextCode: string;
  diRegistrationCode: string;
  entitiesDetected: string[];
  warnings: string[];
}

export function generateDbContext(
  source: string,
  options: DbContextGeneratorOptions = {},
): DbContextGenerationResult {
  const contextName = pascalCase(options.contextName || 'AppDbContext', 'AppDbContext');
  const ns = (options.namespace || 'MyApp.Infrastructure.Persistence').trim() || 'MyApp.Infrastructure.Persistence';
  const provider: DbContextProvider = options.provider ?? 'sqlserver';
  const inputMode: DbContextInputMode = options.inputMode ?? 'csharp';
  const applyFromAssembly = options.applyConfigurationsFromAssembly ?? true;
  const includeAuditing = options.includeAuditingInterceptor ?? true;
  const includeSoftDelete = options.includeSoftDeleteFilter ?? false;
  const schemaPrefix = options.includeSchemaPrefix?.trim();

  const warnings: string[] = [];
  let entityNames: string[] = [];
  let entityMap = new Map<string, EntityInfo>();
  let inlineFluentBlock = '';

  if (inputMode === 'sql') {
    const parsed = parseSqlDdl(source, provider === 'sqlserver' ? 'tsql' : provider);
    for (const d of parsed.diagnostics) {
      warnings.push(`Line ${d.line}:${d.column} — ${d.message}`);
    }
    entityNames = parsed.tables.map((t) => pascalCase(t.name, 'Entity'));
    if (!applyFromAssembly && parsed.tables.length > 0) {
      inlineFluentBlock = parsed.tables
        .map((t) => {
          const entName = pascalCase(t.name, 'Entity');
          const lines: string[] = [`        modelBuilder.Entity<${entName}>(entity =>`, '        {'];
          lines.push(
            t.schema
              ? `            entity.ToTable("${t.name}", "${t.schema}");`
              : `            entity.ToTable("${t.name}");`,
          );
          if (t.primaryKey && t.primaryKey.columns.length > 0) {
            if (t.primaryKey.columns.length === 1) {
              lines.push(`            entity.HasKey(e => e.${pascalCase(t.primaryKey.columns[0])});`);
            } else {
              const keys = t.primaryKey.columns.map((c) => `e.${pascalCase(c)}`).join(', ');
              lines.push(`            entity.HasKey(e => new { ${keys} });`);
            }
          }
          for (const col of t.columns) {
            const prop = pascalCase(col.name);
            const chains: string[] = [];
            if (typeof col.length === 'number') chains.push(`.HasMaxLength(${col.length})`);
            if (!col.nullable && !col.isPrimaryKey) chains.push('.IsRequired()');
            if (col.precision !== undefined && col.scale !== undefined) {
              chains.push(`.HasPrecision(${col.precision}, ${col.scale})`);
            }
            if (chains.length > 0) {
              lines.push(`            entity.Property(e => e.${prop})${chains.join('')};`);
            }
          }
          lines.push('        });');
          return lines.join('\n');
        })
        .join('\n\n');
    }
  } else {
    const parsed = parseCSharpEntities(source, { tableNaming: 'plural' });
    entityNames = parsed.entities.map((e) => e.name);
    for (const e of parsed.entities) entityMap.set(e.name, e);
    if (!applyFromAssembly && parsed.entities.length > 0) {
      inlineFluentBlock = generateEfConfiguration(source, {
        tableNaming: 'plural',
        schema: schemaPrefix,
        enableSoftDelete: includeSoftDelete,
      });
    }
  }

  if (entityNames.length === 0) {
    warnings.push('No entities or CREATE TABLE definitions were detected. Paste C# classes or SQL DDL.');
  }

  const dbSetLines = entityNames
    .map((name) => `    public DbSet<${name}> ${pluralize(name)} => Set<${name}>();`)
    .join('\n');

  const onModelBody: string[] = [];
  if (schemaPrefix) {
    onModelBody.push(`        modelBuilder.HasDefaultSchema("${schemaPrefix}");`);
  }
  if (applyFromAssembly) {
    onModelBody.push(`        modelBuilder.ApplyConfigurationsFromAssembly(typeof(${contextName}).Assembly);`);
  } else if (inlineFluentBlock) {
    onModelBody.push(
      inputMode === 'sql'
        ? inlineFluentBlock
        : '        // Inline entity configurations:\n' +
            inlineFluentBlock
              .split('\n')
              .map((l) => `        // ${l}`)
              .join('\n'),
    );
  }

  if (includeSoftDelete) {
    const softDeleteEntities = entityNames.filter((name) => {
      const info = entityMap.get(name);
      return !info || info.properties.some((p) => p.name === 'IsDeleted');
    });
    for (const name of softDeleteEntities) {
      onModelBody.push(`        modelBuilder.Entity<${name}>().HasQueryFilter(e => !e.IsDeleted);`);
    }
  }

  const auditingMethod = includeAuditing
    ? `\n    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)\n    {\n        var utcNow = DateTime.UtcNow;\n        foreach (var entry in ChangeTracker.Entries())\n        {\n            if (entry.State == EntityState.Added && entry.Metadata.FindProperty("CreatedAtUtc") is not null)\n            {\n                entry.Property("CreatedAtUtc").CurrentValue = utcNow;\n            }\n            if (entry.State == EntityState.Modified && entry.Metadata.FindProperty("UpdatedAtUtc") is not null)\n            {\n                entry.Property("UpdatedAtUtc").CurrentValue = utcNow;\n            }\n        }\n        return base.SaveChangesAsync(cancellationToken);\n    }`
    : '';

  const dbContextCode = `using Microsoft.EntityFrameworkCore;

namespace ${ns};

public sealed class ${contextName}(DbContextOptions<${contextName}> options) : DbContext(options)
{
${dbSetLines || '    // Add DbSet<TEntity> properties here'}

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
${onModelBody.join('\n')}
    }${auditingMethod}
}`;

  const providerCall =
    provider === 'postgres'
      ? `options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection"))`
      : provider === 'mysql'
        ? `options.UseMySql(builder.Configuration.GetConnectionString("DefaultConnection"), ServerVersion.AutoDetect(builder.Configuration.GetConnectionString("DefaultConnection")))`
        : provider === 'sqlite'
          ? `options.UseSqlite(builder.Configuration.GetConnectionString("DefaultConnection"))`
          : `options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection"))`;

  const diRegistrationCode = `// Program.cs
builder.Services.AddDbContext<${contextName}>(options =>
    ${providerCall});`;

  return {
    dbContextCode,
    diRegistrationCode,
    entitiesDetected: entityNames,
    warnings,
  };
}

