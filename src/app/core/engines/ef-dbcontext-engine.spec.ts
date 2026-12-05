import { describe, it, expect } from 'vitest';
import { generateDbContext } from './ef-dbcontext-engine';

describe('ef-dbcontext-engine', () => {
  it('generates DbContext and DI registration from C# entity classes', () => {
    const entities = `
      public class Customer
      {
          public int Id { get; set; }
          public bool IsDeleted { get; set; }
      }

      public class Order
      {
          public int Id { get; set; }
      }
    `;

    const res = generateDbContext(entities, {
      contextName: 'CommerceDbContext',
      namespace: 'Commerce.Infrastructure',
      provider: 'postgres',
      inputMode: 'csharp',
      includeSoftDeleteFilter: true,
    });

    expect(res.entitiesDetected).toEqual(['Customer', 'Order']);
    expect(res.dbContextCode).toContain('public sealed class CommerceDbContext(DbContextOptions<CommerceDbContext> options)');
    expect(res.dbContextCode).toContain('public DbSet<Customer> Customers => Set<Customer>();');
    expect(res.dbContextCode).toContain('public DbSet<Order> Orders => Set<Order>();');
    expect(res.dbContextCode).toContain('HasQueryFilter(e => !e.IsDeleted)');
    expect(res.diRegistrationCode).toContain('UseNpgsql');
  });

  it('generates DbContext and inline Fluent configuration from SQL DDL', () => {
    const ddl = `
      CREATE TABLE dbo.Product (
        Id INT PRIMARY KEY,
        Name NVARCHAR(150) NOT NULL,
        Price DECIMAL(18, 2) NOT NULL
      );
    `;

    const res = generateDbContext(ddl, {
      contextName: 'CatalogDbContext',
      provider: 'sqlserver',
      inputMode: 'sql',
      applyConfigurationsFromAssembly: false,
    });

    expect(res.entitiesDetected).toEqual(['Product']);
    expect(res.dbContextCode).toContain('entity.ToTable("Product", "dbo")');
    expect(res.dbContextCode).toContain('entity.Property(e => e.Name).HasMaxLength(150).IsRequired()');
    expect(res.dbContextCode).toContain('entity.Property(e => e.Price).IsRequired().HasPrecision(18, 2)');
    expect(res.diRegistrationCode).toContain('UseSqlServer');
  });
});
