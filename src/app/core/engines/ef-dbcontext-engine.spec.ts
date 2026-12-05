import { describe, it, expect } from 'vitest';
import { generateDbContext } from './ef-dbcontext-engine';
import { generateEfConfiguration, parseCSharpEntities } from './ef-configuration-engine';

describe('EF Core Generators', () => {
  it('parses C# classes containing constructors/methods and explicit [ForeignKey] attributes', () => {
    const csharp = `
[Owned]
public class Address
{
    public string Street { get; set; } = string.Empty;
}

public class Author
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public ICollection<Book> Books { get; set; } = new List<Book>();
}

public class Book
{
    public Book() { }
    public int Id { get; set; }
    [Column("Price", TypeName = "decimal(18,2)")]
    public decimal Price { get; set; }
    public int? WriterKey { get; set; }
    [ForeignKey(nameof(WriterKey))]
    public Author? Writer { get; set; }
    public Address ShippingAddress { get; set; } = new();
}
`;
    const parsed = parseCSharpEntities(csharp);
    expect(parsed.entities.map((e) => e.name)).toEqual(['Address', 'Author', 'Book']);

    const book = parsed.entities.find((e) => e.name === 'Book')!;
    expect(book.properties.some((p) => p.name === 'ShippingAddress')).toBe(true);
    expect(book.foreignKeys.some((fk) => fk.name === 'WriterKey' && fk.foreignKeyFor === 'Writer')).toBe(true);

    const fluent = generateEfConfiguration(csharp);
    expect(fluent).toContain('.HasForeignKey(e => e.WriterKey)');
    expect(fluent).toContain('.IsRequired(false)');
    expect(fluent).toContain('builder.OwnsOne(e => e.ShippingAddress);');
  });

  it('generates valid ApplyConfiguration calls instead of commented code when applyFromAssembly is false', () => {
    const result = generateDbContext(
      'public class Order { public int Id { get; set; } public string Code { get; set; } = ""; }',
      {
        inputMode: 'csharp',
        contextName: 'SalesDbContext',
        applyConfigurationsFromAssembly: false,
      },
    );

    expect(result.entitiesDetected).toEqual(['Order']);
    expect(result.dbContextCode).toContain('modelBuilder.ApplyConfiguration(new OrderConfiguration());');
    expect(result.dbContextCode).not.toContain('// using Microsoft.EntityFrameworkCore');
  });
});
