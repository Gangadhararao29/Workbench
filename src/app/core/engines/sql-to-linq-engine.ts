import { camelCase, pascalCase, pluralize } from './code-naming';
import { stripSqlComments } from './sql-to-csharp-engine';

export interface SqlToLinqResult {
  linqCode: string;
  warnings: string[];
  unsupportedFeatures: string[];
}

export interface LinqPatternExample {
  id: string;
  title: string;
  category: 'Querying' | 'Filtering' | 'Joins & Projections' | 'Mutations' | 'Performance';
  description: string;
  code: string;
}

export const COMMON_LINQ_PATTERNS: LinqPatternExample[] = [
  {
    id: 'pagination',
    title: 'Offset Pagination (AsNoTracking + Count)',
    category: 'Querying',
    description: 'Read-only paged list with deterministic ordering and total count.',
    code: `var query = dbContext.Orders
    .AsNoTracking()
    .Where(o => o.Status == "Paid");

var totalCount = await query.CountAsync(cancellationToken);
var items = await query
    .OrderByDescending(o => o.CreatedAtUtc)
    .Skip((page - 1) * pageSize)
    .Take(pageSize)
    .Select(o => new OrderSummaryDto(o.Id, o.OrderNumber, o.TotalAmount))
    .ToListAsync(cancellationToken);`,
  },
  {
    id: 'dynamic-filter',
    title: 'Conditional / Optional Filtering',
    category: 'Filtering',
    description: 'Compose IQueryable filters cleanly before executing SQL.',
    code: `var query = dbContext.Products.AsNoTracking().AsQueryable();

if (!string.IsNullOrWhiteSpace(search))
{
    query = query.Where(p => EF.Functions.Like(p.Name, $"%{search}%"));
}

if (minPrice.HasValue)
{
    query = query.Where(p => p.Price >= minPrice.Value);
}

var results = await query.OrderBy(p => p.Name).ToListAsync(cancellationToken);`,
  },
  {
    id: 'include-projection',
    title: 'Eager Loading vs DTO Projection',
    category: 'Joins & Projections',
    description: 'Prefer Select projections for read endpoints; use Include + AsSplitQuery when loading full aggregates.',
    code: `// Preferred for read endpoints (no tracking, minimal columns):
var orders = await dbContext.Orders
    .AsNoTracking()
    .Where(o => o.CustomerId == customerId)
    .Select(o => new OrderDetailsDto(
        o.Id,
        o.Customer.Email,
        o.Items.Select(i => new OrderItemDto(i.ProductId, i.Quantity)).ToList()))
    .ToListAsync(cancellationToken);

// Aggregate loading with split queries to avoid Cartesian explosion:
var orderGraph = await dbContext.Orders
    .Include(o => o.Customer)
    .Include(o => o.Items)
    .AsSplitQuery()
    .FirstOrDefaultAsync(o => o.Id == orderId, cancellationToken);`,
  },
  {
    id: 'bulk-execute',
    title: 'EF Core 7+ Bulk ExecuteUpdate / ExecuteDelete',
    category: 'Mutations',
    description: 'Execute set-based UPDATE/DELETE in a single SQL statement without loading entities.',
    code: `var updatedRows = await dbContext.Orders
    .Where(o => o.Status == "Pending" && o.CreatedAtUtc < cutoffUtc)
    .ExecuteUpdateAsync(setters => setters
        .SetProperty(o => o.Status, "Expired")
        .SetProperty(o => o.UpdatedAtUtc, DateTime.UtcNow),
        cancellationToken);

var deletedRows = await dbContext.AuditLogs
    .Where(l => l.CreatedAtUtc < retentionCutoff)
    .ExecuteDeleteAsync(cancellationToken);`,
  },
  {
    id: 'compiled-query',
    title: 'Compiled Query for Hot Paths',
    category: 'Performance',
    description: 'Eliminate LINQ expression-tree compilation overhead on high-throughput lookups.',
    code: `private static readonly Func<AppDbContext, int, CancellationToken, Task<Customer?>> GetCustomerByIdQuery =
    EF.CompileAsyncQuery((AppDbContext db, int id, CancellationToken ct) =>
        db.Customers.AsNoTracking().FirstOrDefault(c => c.Id == id));

// Usage:
var customer = await GetCustomerByIdQuery(dbContext, customerId, cancellationToken);`,
  },
];

const SQL_CLAUSE_KEYWORDS = new Set([
  'WHERE',
  'ORDER',
  'GROUP',
  'HAVING',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'CROSS',
  'OUTER',
  'JOIN',
  'ON',
  'LIMIT',
  'OFFSET',
  'FETCH',
  'UNION',
  'EXCEPT',
  'INTERSECT',
  'FOR',
]);

function toDbSetName(tableRaw: string): string {
  const pascal = pascalCase(tableRaw, 'Entity');
  if (/s$/i.test(pascal) && !/(ss|us|is|status|alias|address)$/i.test(pascal)) {
    return pascal;
  }
  return pluralize(pascal);
}

function translateCondition(rawWhere: string, defaultAlias: string): { expr: string; warnings: string[] } {
  const warnings: string[] = [];
  // Split by AND / OR at top level
  const tokens = rawWhere.split(/\s+(AND|OR)\s+/i);
  const parts: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const piece = tokens[i].trim();
    if (!piece) continue;
    const upper = piece.toUpperCase();
    if (upper === 'AND') {
      parts.push('&&');
      continue;
    }
    if (upper === 'OR') {
      parts.push('||');
      continue;
    }

    const isNullMatch = piece.match(/^([a-zA-Z0-9_.\[\]"`]+)\s+IS\s+(NOT\s+)?NULL$/i);
    if (isNullMatch) {
      const prop = formatColAccess(isNullMatch[1], defaultAlias);
      parts.push(`${prop} ${isNullMatch[2] ? '!=' : '=='} null`);
      continue;
    }

    const inMatch = piece.match(/^([a-zA-Z0-9_.\[\]"`]+)\s+(NOT\s+)?IN\s*\(([^)]+)\)$/i);
    if (inMatch) {
      const prop = formatColAccess(inMatch[1], defaultAlias);
      const isNot = Boolean(inMatch[2]);
      const items = inMatch[3]
        .split(',')
        .map((v) => formatSqlLiteral(v.trim()))
        .join(', ');
      parts.push(`${isNot ? '!' : ''}new[] { ${items} }.Contains(${prop})`);
      continue;
    }

    const likeMatch = piece.match(/^([a-zA-Z0-9_.\[\]"`]+)\s+(NOT\s+)?LIKE\s+'([^']*)'$/i);
    if (likeMatch) {
      const prop = formatColAccess(likeMatch[1], defaultAlias);
      const isNot = Boolean(likeMatch[2]);
      const pattern = likeMatch[3];
      let call = '';
      if (pattern.startsWith('%') && pattern.endsWith('%')) {
        call = `${prop}.Contains("${pattern.slice(1, -1)}")`;
      } else if (pattern.endsWith('%')) {
        call = `${prop}.StartsWith("${pattern.slice(0, -1)}")`;
      } else if (pattern.startsWith('%')) {
        call = `${prop}.EndsWith("${pattern.slice(1)}")`;
      } else {
        call = `EF.Functions.Like(${prop}, "${pattern}")`;
      }
      parts.push(isNot ? `!${call}` : call);
      continue;
    }

    const cmpMatch = piece.match(/^([a-zA-Z0-9_.\[\]"`]+)\s*(=|!=|<>|>=|<=|>|<)\s*(.+)$/);
    if (cmpMatch) {
      const prop = formatColAccess(cmpMatch[1], defaultAlias);
      const op = cmpMatch[2] === '=' ? '==' : cmpMatch[2] === '<>' ? '!=' : cmpMatch[2];
      const val = formatSqlLiteral(cmpMatch[3].trim());
      parts.push(`${prop} ${op} ${val}`);
      continue;
    }

    warnings.push(`Could not translate WHERE predicate "${piece}" automatically.`);
    parts.push(`/* TODO: ${piece} */ true`);
  }

  return { expr: parts.join(' '), warnings };
}

function formatColAccess(raw: string, defaultAlias: string): string {
  const clean = raw.replace(/[\[\]"`]/g, '');
  if (clean.includes('.')) {
    const [alias, col] = clean.split('.');
    return `${camelCase(alias)}.${pascalCase(col)}`;
  }
  return `${defaultAlias}.${pascalCase(clean)}`;
}

function formatSqlLiteral(val: string): string {
  if (/^N?'([^']*)'$/i.test(val)) {
    const inner = val.replace(/^N?'|'$/gi, '');
    return `"${inner}"`;
  }
  if (/^@\w+$/.test(val)) {
    return camelCase(val.slice(1));
  }
  if (/^(true|false)$/i.test(val)) {
    return val.toLowerCase();
  }
  return val;
}

/**
 * Translates supported SQL SELECT patterns into EF Core LINQ method syntax
 * and explicitly reports unsupported SQL constructs.
 */
export function translateSqlToLinq(
  rawSql: string,
  contextVar = 'dbContext',
): SqlToLinqResult {
  const warnings: string[] = [];
  const unsupportedFeatures: string[] = [];
  const clean = stripSqlComments(rawSql).trim().replace(/;+$/, '');

  if (!clean) {
    return { linqCode: '', warnings: ['Enter a SQL SELECT query to translate.'], unsupportedFeatures };
  }

  // Detect explicitly unsupported complex SQL features
  if (/^\s*WITH\b/i.test(clean)) unsupportedFeatures.push('CTEs (WITH ...)');
  if (/\bOVER\s*\(/i.test(clean)) unsupportedFeatures.push('Window functions (OVER (...))');
  if (/\bUNION\b/i.test(clean)) unsupportedFeatures.push('UNION / UNION ALL');
  if (/\bHAVING\b/i.test(clean)) unsupportedFeatures.push('HAVING clause');
  if (/\bPIVOT\b|\bUNPIVOT\b/i.test(clean)) unsupportedFeatures.push('PIVOT / UNPIVOT');
  if (/^\s*(INSERT|UPDATE|DELETE|MERGE)\b/i.test(clean)) {
    unsupportedFeatures.push('DML statements (use ExecuteUpdateAsync / ExecuteDeleteAsync or DbContext)');
  }

  if (unsupportedFeatures.length > 0) {
    return {
      linqCode: `// Unsupported SQL construct(s) detected: ${unsupportedFeatures.join(', ')}\n// Recommended EF Core fallback:\nvar rows = await ${contextVar}.Database\n    .SqlQuery<ResultDto>($@"${clean.replace(/"/g, '""')}")\n    .ToListAsync(cancellationToken);`,
      warnings: [
        `Unsupported SQL features: ${unsupportedFeatures.join(', ')}. Showing EF Core SqlQuery<T> fallback.`,
      ],
      unsupportedFeatures,
    };
  }

  const selectMatch = clean.match(
    /^SELECT\s+(?:(DISTINCT)\s+)?(?:TOP\s+\(?(\d+)\)?\s+)?([\s\S]+?)\s+FROM\s+([a-zA-Z0-9_.\[\]"`]+)(?:\s+(?:AS\s+)?([a-zA-Z_]\w*))?([\s\S]*)$/i,
  );

  if (!selectMatch) {
    return {
      linqCode: '',
      warnings: ['Only standard SELECT ... FROM ... queries are supported by the translator.'],
      unsupportedFeatures: ['Non-SELECT or unrecognized syntax'],
    };
  }

  const isDistinct = Boolean(selectMatch[1]);
  const topN = selectMatch[2] ? parseInt(selectMatch[2], 10) : null;
  const selectColsRaw = selectMatch[3].trim();
  const tableRaw = selectMatch[4].replace(/[\[\]"`]/g, '').split('.').pop()!;
  const dbSetName = toDbSetName(tableRaw);
  const rawAliasCandidate = selectMatch[5];
  let remainder = (selectMatch[6] || '').trim();
  const isClauseKeyword =
    Boolean(rawAliasCandidate) && SQL_CLAUSE_KEYWORDS.has(rawAliasCandidate.toUpperCase());
  if (isClauseKeyword) {
    remainder = `${rawAliasCandidate}${remainder ? ' ' + remainder : ''}`;
  }
  const alias =
    rawAliasCandidate && !isClauseKeyword
      ? camelCase(rawAliasCandidate)
      : camelCase(tableRaw).slice(0, 1) || 'x';

  // Extract optional LIMIT / OFFSET / FETCH FIRST
  let limitN: number | null = topN;
  let offsetN: number | null = null;
  const limitMatch = remainder.match(/\bLIMIT\s+(\d+)(?:\s+OFFSET\s+(\d+))?\s*$/i);
  if (limitMatch) {
    limitN = parseInt(limitMatch[1], 10);
    if (limitMatch[2]) offsetN = parseInt(limitMatch[2], 10);
    remainder = remainder.slice(0, limitMatch.index).trim();
  }
  const offsetFetchMatch = remainder.match(
    /\bOFFSET\s+(\d+)\s+ROWS?\s+FETCH\s+(?:NEXT|FIRST)\s+(\d+)\s+ROWS?\s+ONLY\s*$/i,
  );
  if (offsetFetchMatch) {
    offsetN = parseInt(offsetFetchMatch[1], 10);
    limitN = parseInt(offsetFetchMatch[2], 10);
    remainder = remainder.slice(0, offsetFetchMatch.index).trim();
  }

  // Extract ORDER BY
  let orderByRaw = '';
  const orderMatch = remainder.match(/\bORDER\s+BY\s+([\s\S]+)$/i);
  if (orderMatch) {
    orderByRaw = orderMatch[1].trim();
    remainder = remainder.slice(0, orderMatch.index).trim();
  }

  // Extract GROUP BY
  let groupByRaw = '';
  const groupMatch = remainder.match(/\bGROUP\s+BY\s+([\s\S]+)$/i);
  if (groupMatch) {
    groupByRaw = groupMatch[1].trim();
    remainder = remainder.slice(0, groupMatch.index).trim();
  }

  // Extract WHERE
  let whereRaw = '';
  const whereMatch = remainder.match(/\bWHERE\s+([\s\S]+)$/i);
  if (whereMatch) {
    whereRaw = whereMatch[1].trim();
    remainder = remainder.slice(0, whereMatch.index).trim();
  }

  // Extract JOINs
  const joinRegex = /\b(INNER|LEFT(?:\s+OUTER)?)\s+JOIN\s+([a-zA-Z0-9_.\[\]"`]+)(?:\s+(?:AS\s+)?([a-zA-Z_]\w*))?\s+ON\s+([^\s]+)\s*=\s*([^\s]+)/gi;
  const joins: Array<{ kind: string; dbSet: string; alias: string; leftKey: string; rightKey: string }> = [];
  let jMatch: RegExpExecArray | null;
  while ((jMatch = joinRegex.exec(remainder)) !== null) {
    const jTable = jMatch[2].replace(/[\[\]"`]/g, '').split('.').pop()!;
    joins.push({
      kind: jMatch[1].toUpperCase(),
      dbSet: toDbSetName(jTable),
      alias: jMatch[3] ? camelCase(jMatch[3]) : camelCase(jTable).slice(0, 1) || 'j',
      leftKey: jMatch[4],
      rightKey: jMatch[5],
    });
  }

  const chain: string[] = [`${contextVar}.${dbSetName}`, '    .AsNoTracking()'];

  if (joins.length > 0) {
    for (const j of joins) {
      if (j.kind.startsWith('LEFT')) {
        warnings.push(`LEFT JOIN on ${j.dbSet} translates using EF Core navigation Include() or GroupJoin() — verify navigation property name.`);
        chain.push(`    .Include(${alias} => ${alias}.${pascalCase(j.dbSet.replace(/s$/, ''))})`);
      } else {
        chain.push(
          `    .Join(${contextVar}.${j.dbSet}, ${alias} => ${formatColAccess(j.leftKey, alias)}, ${j.alias} => ${formatColAccess(j.rightKey, j.alias)}, (${alias}, ${j.alias}) => new { ${alias}, ${j.alias} })`,
        );
      }
    }
  }

  if (whereRaw) {
    const cond = translateCondition(whereRaw, alias);
    warnings.push(...cond.warnings);
    chain.push(`    .Where(${alias} => ${cond.expr})`);
  }

  if (groupByRaw) {
    const groupCols = groupByRaw.split(',').map((c) => formatColAccess(c.trim(), alias));
    const keyExpr = groupCols.length === 1 ? groupCols[0] : `new { ${groupCols.join(', ')} }`;
    chain.push(`    .GroupBy(${alias} => ${keyExpr})`);
  }

  if (orderByRaw) {
    const orderItems = orderByRaw.split(',').map((item) => item.trim()).filter(Boolean);
    orderItems.forEach((item, idx) => {
      const desc = /\bDESC\s*$/i.test(item);
      const colRaw = item.replace(/\s+(ASC|DESC)\s*$/i, '').trim();
      const method = idx === 0 ? (desc ? 'OrderByDescending' : 'OrderBy') : (desc ? 'ThenByDescending' : 'ThenBy');
      chain.push(`    .${method}(${alias} => ${formatColAccess(colRaw, alias)})`);
    });
  }

  if (offsetN !== null && offsetN > 0) {
    chain.push(`    .Skip(${offsetN})`);
  }

  // Projection
  const countStarMatch = selectColsRaw.match(/^COUNT\s*\(\s*\*\s*\)(?:\s+AS\s+\w+)?$/i);
  if (countStarMatch && !groupByRaw) {
    chain.push('    .CountAsync(cancellationToken)');
    return {
      linqCode: `var count = await ${chain.join('\n')};`,
      warnings,
      unsupportedFeatures,
    };
  }

  if (selectColsRaw !== '*') {
    const projItems = selectColsRaw.split(',').map((s) => s.trim()).filter(Boolean);
    const props = projItems.map((item) => {
      if (groupByRaw) {
        const countAlias = item.match(/^COUNT\s*\(\s*\*?\s*\)\s*(?:AS\s+(\w+))?$/i);
        if (countAlias) return `${countAlias[1] ? pascalCase(countAlias[1]) : 'Count'} = g.Count()`;
        return `${pascalCase(item.replace(/[\[\]"`]/g, '').split('.').pop()!)} = g.Key`;
      }
      const asMatch = item.match(/^([\s\S]+?)\s+AS\s+([a-zA-Z_]\w*)$/i);
      if (asMatch) {
        return `${pascalCase(asMatch[2])} = ${formatColAccess(asMatch[1].trim(), alias)}`;
      }
      return formatColAccess(item, alias);
    });
    const lambdaParam = groupByRaw ? 'g' : alias;
    chain.push(`    .Select(${lambdaParam} => new\n    {\n        ${props.join(',\n        ')}\n    })`);
  }

  if (isDistinct) {
    chain.push('    .Distinct()');
  }

  if (limitN !== null) {
    chain.push(`    .Take(${limitN})`);
  }

  chain.push('    .ToListAsync(cancellationToken)');

  return {
    linqCode: `var results = await ${chain.join('\n')};`,
    warnings,
    unsupportedFeatures,
  };
}

