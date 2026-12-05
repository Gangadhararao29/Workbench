import { describe, it, expect } from 'vitest';
import { translateSqlToLinq } from './sql-to-linq-engine';

describe('sql-to-linq-engine', () => {
  it('translates SELECT with WHERE, LIKE, IN, ORDER BY, and LIMIT/OFFSET into EF Core LINQ', () => {
    const sql = `
      SELECT o.Id, o.OrderNumber AS Number, o.TotalAmount
      FROM Orders o
      WHERE o.Status IN ('Paid', 'Shipped') AND o.Notes LIKE '%urgent%' AND o.DeletedAt IS NULL
      ORDER BY o.CreatedAt DESC, o.Id ASC
      LIMIT 20 OFFSET 40;
    `;

    const res = translateSqlToLinq(sql);
    expect(res.unsupportedFeatures).toEqual([]);
    expect(res.linqCode).toContain('dbContext.Orders');
    expect(res.linqCode).toContain('.AsNoTracking()');
    expect(res.linqCode).toContain('new[] { "Paid", "Shipped" }.Contains(o.Status)');
    expect(res.linqCode).toContain('o.Notes.Contains("urgent")');
    expect(res.linqCode).toContain('o.DeletedAt == null');
    expect(res.linqCode).toContain('.OrderByDescending(o => o.CreatedAt)');
    expect(res.linqCode).toContain('.ThenBy(o => o.Id)');
    expect(res.linqCode).toContain('.Skip(40)');
    expect(res.linqCode).toContain('.Take(20)');
    expect(res.linqCode).toContain('Number = o.OrderNumber');
  });

  it('flags unsupported CTE and window function syntax with SqlQuery fallback', () => {
    const sql = `
      WITH Ranked AS (
        SELECT Id, ROW_NUMBER() OVER (ORDER BY Id DESC) AS rn FROM Orders
      )
      SELECT * FROM Ranked WHERE rn = 1;
    `;

    const res = translateSqlToLinq(sql);
    expect(res.unsupportedFeatures.length).toBeGreaterThanOrEqual(2);
    expect(res.linqCode).toContain('SqlQuery<ResultDto>');
    expect(res.warnings[0]).toContain('Unsupported SQL features');
  });
});

