export type EfCheatsheetCategory =
  | 'Querying'
  | 'Joins & Loading'
  | 'Aggregates & Checks'
  | 'Create, Update & Delete'
  | 'Raw SQL'
  | 'Transactions & Concurrency'
  | 'Modeling & Config'
  | 'Diagnostics & Perf';

export const EF_CHEATSHEET_CATEGORIES: readonly EfCheatsheetCategory[] = [
  'Querying',
  'Joins & Loading',
  'Aggregates & Checks',
  'Create, Update & Delete',
  'Raw SQL',
  'Transactions & Concurrency',
  'Modeling & Config',
  'Diagnostics & Perf',
];

export interface EfCheatsheetPattern {
  title: string;
  description: string;
  category: EfCheatsheetCategory;
  efVersion: string;
  tags: string;
  note?: string;
  code: string;
}

export const EF_CHEATSHEET_PATTERNS: EfCheatsheetPattern[] = [
  {
    title: 'Get Single Record (Find vs FirstOrDefault vs SingleOrDefault)',
    description:
      'Pick the right single-row lookup depending on primary key caching and whether duplicate rows should throw.',
    category: 'Querying',
    efVersion: 'EF Core 6+',
    tags: 'find findasync firstordefault singleordefault lookup by id get one',
    note: 'FindAsync checks tracked entities before hitting SQL. Prefer FirstOrDefaultAsync (TOP 1); use SingleOrDefaultAsync (TOP 2) only when >1 row must throw.',
    code: `// 1. Primary key lookup (checks in-memory change tracker first):
var byId = await dbContext.Orders.FindAsync([orderId], ct);

// 2. Normal lookup (SQL TOP 1 — returns first match or null):
var byNumber = await dbContext.Orders
    .AsNoTracking()
    .FirstOrDefaultAsync(o => o.OrderNumber == orderNumber, ct);

// 3. Strictly unique check (SQL TOP 2 — throws if more than 1 match):
var byEmail = await dbContext.Customers
    .AsNoTracking()
    .SingleOrDefaultAsync(c => c.Email == email, ct);`,
  },
  {
    title: 'Read-Only DTO Projection (AsNoTracking + Select)',
    description:
      'Fetch only the columns your API response or view needs without change-tracker overhead.',
    category: 'Querying',
    efVersion: 'EF Core 6+',
    tags: 'select projection dto asnotracking read only map columns',
    note: 'Projecting with Select() pulls only the referenced columns and automatically skips Include() for simple related fields.',
    code: `var orders = await dbContext.Orders
    .AsNoTracking()
    .Where(o => o.CustomerId == customerId)
    .OrderByDescending(o => o.CreatedAtUtc)
    .Select(o => new OrderSummaryDto(
        o.Id,
        o.OrderNumber,
        o.Customer.Email,
        o.Items.Count,
        o.TotalAmount))
    .ToListAsync(ct);`,
  },
  {
    title: 'Filter with IN, LIKE, Nulls & Date Ranges',
    description:
      'Combine list membership (IN), wildcard text matching, null checks, and half-open date intervals.',
    category: 'Querying',
    efVersion: 'EF Core 6+',
    tags: 'where in contains like null date range filter search',
    note: 'Use >= from && < toExclusive for date ranges so timestamps on the end boundary are handled accurately.',
    code: `var statuses = new[] { "Paid", "Shipped" };

var orders = await dbContext.Orders
    .AsNoTracking()
    .Where(o => statuses.Contains(o.Status)
             && EF.Functions.Like(o.OrderNumber, $"%{term}%")
             && o.DeletedAtUtc == null
             && o.CreatedAtUtc >= fromUtc
             && o.CreatedAtUtc < toUtcExclusive)
    .ToListAsync(ct);`,
  },
  {
    title: 'Dynamic Optional Filters (IQueryable Composition)',
    description:
      'Build search endpoints where each filter parameter is applied only when provided, before SQL executes.',
    category: 'Querying',
    efVersion: 'EF Core 6+',
    tags: 'iqueryable conditional optional search filter dynamic predicate',
    note: 'Keep the variable typed as IQueryable<T> so every Where() combines into one SQL query instead of filtering in memory.',
    code: `IQueryable<Product> query = dbContext.Products.AsNoTracking();

if (!string.IsNullOrWhiteSpace(search))
    query = query.Where(p => p.Name.Contains(search));

if (minPrice.HasValue)
    query = query.Where(p => p.Price >= minPrice.Value);

if (categoryIds is { Count: > 0 })
    query = query.Where(p => categoryIds.Contains(p.CategoryId));

var results = await query
    .OrderBy(p => p.Name)
    .ToListAsync(ct);`,
  },
  {
    title: 'Offset Pagination with Total Count (Skip / Take)',
    description:
      'Return a page of DTOs plus total matching rows for numbered page controls (Page 1, 2, 3...).',
    category: 'Querying',
    efVersion: 'EF Core 6+',
    tags: 'pagination paging skip take orderby thenby countasync total count',
    note: 'Always add a unique tie-breaker (.ThenBy(o => o.Id)) so rows never jump between pages when sort keys collide.',
    code: `var baseQuery = dbContext.Orders
    .AsNoTracking()
    .Where(o => o.Status == "Paid");

var totalCount = await baseQuery.CountAsync(ct);

var items = await baseQuery
    .OrderByDescending(o => o.CreatedAtUtc)
    .ThenBy(o => o.Id)
    .Skip((page - 1) * pageSize)
    .Take(pageSize)
    .Select(o => new OrderDto(o.Id, o.OrderNumber, o.TotalAmount))
    .ToListAsync(ct);`,
  },
  {
    title: 'Keyset (Cursor) Pagination for Large Tables',
    description:
      'Constant-time pagination for infinite scroll or large datasets without slow OFFSET scans.',
    category: 'Querying',
    efVersion: 'EF Core 6+',
    tags: 'keyset cursor pagination infinite scroll performance take',
    note: 'Fetch pageSize + 1 rows to know whether a next page exists without running a separate COUNT(*) query.',
    code: `var rows = await dbContext.Orders
    .AsNoTracking()
    .Where(o => lastId == null || o.Id > lastId)
    .OrderBy(o => o.Id)
    .Take(pageSize + 1)
    .Select(o => new OrderDto(o.Id, o.OrderNumber, o.TotalAmount))
    .ToListAsync(ct);

var hasMore = rows.Count > pageSize;
var items = hasMore ? rows[..pageSize] : rows;
var nextCursor = items.Count > 0 ? items[^1].Id : (int?)null;`,
  },
  {
    title: 'Eager Loading & Split Queries (Include / AsSplitQuery)',
    description:
      'Load an aggregate with filtered child collections while preventing SQL Cartesian explosion.',
    category: 'Joins & Loading',
    efVersion: 'EF Core 5+',
    tags: 'include theninclude filtered include assplitquery eager loading navigation',
    note: 'Use AsSplitQuery() when including multiple collections. For read-only screens, prefer Select() DTO projection over Include().',
    code: `var order = await dbContext.Orders
    .Include(o => o.Customer)
    .Include(o => o.Items.Where(i => !i.IsCancelled))
        .ThenInclude(i => i.Product)
    .AsSplitQuery()
    .FirstOrDefaultAsync(o => o.Id == orderId, ct);`,
  },
  {
    title: 'Explicit LEFT JOIN (Without Navigation Properties)',
    description:
      'Left-join two DbSets cleanly using LINQ query syntax when entities do not have a navigation property.',
    category: 'Joins & Loading',
    efVersion: 'EF Core 6+',
    tags: 'left join groupjoin defaultifempty join no navigation',
    note: 'Query syntax (join ... into ... DefaultIfEmpty()) is easier to read than GroupJoin + SelectMany and translates directly to SQL LEFT JOIN.',
    code: `var rows = await (
    from c in dbContext.Customers.AsNoTracking()
    join o in dbContext.Orders.AsNoTracking()
        on c.Id equals o.CustomerId into customerOrders
    from o in customerOrders.DefaultIfEmpty()
    select new
    {
        c.Name,
        OrderId = (int?)o.Id,
        OrderNumber = o != null ? o.OrderNumber : null
    })
    .ToListAsync(ct);`,
  },
  {
    title: 'Explicit Loading on an Already-Tracked Entity',
    description:
      'Conditionally load a reference or filtered collection after an entity has already been queried.',
    category: 'Joins & Loading',
    efVersion: 'EF Core 6+',
    tags: 'explicit loading entry reference collection loadasync query',
    note: 'Helpful in write handlers when child rows are only needed after checking a condition on the parent entity.',
    code: `await dbContext.Entry(order)
    .Reference(o => o.Customer)
    .LoadAsync(ct);

await dbContext.Entry(order)
    .Collection(o => o.Items)
    .Query()
    .Where(i => !i.IsCancelled)
    .LoadAsync(ct);`,
  },
  {
    title: 'Existence Checks & Anti-Join (EXISTS / NOT EXISTS)',
    description:
      'Check if matching rows exist with AnyAsync or find parent rows with no matching children.',
    category: 'Aggregates & Checks',
    efVersion: 'EF Core 6+',
    tags: 'exists not exists any all anti join subquery missing children',
    note: 'Never use .CountAsync() > 0 to test existence—AnyAsync stops scanning in SQL at the first matching row.',
    code: `// Fast boolean check (SQL: SELECT CASE WHEN EXISTS(...)):
var hasPending = await dbContext.Orders
    .AnyAsync(o => o.CustomerId == customerId && o.Status == "Pending", ct);

// Anti-join: customers with no recent orders (SQL: NOT EXISTS):
var inactiveCustomers = await dbContext.Customers
    .AsNoTracking()
    .Where(c => !c.Orders.Any(o => o.CreatedAtUtc >= cutoffUtc))
    .ToListAsync(ct);`,
  },
  {
    title: 'Grouping, Aggregates & HAVING (GroupBy)',
    description:
      'Group by single or composite keys, compute SQL aggregates, and filter groups with a post-GroupBy Where.',
    category: 'Aggregates & Checks',
    efVersion: 'EF Core 6+',
    tags: 'groupby having count sum average max min aggregate',
    note: 'Where() before GroupBy becomes SQL WHERE; Where() after GroupBy becomes SQL HAVING.',
    code: `var summary = await dbContext.Orders
    .AsNoTracking()
    .Where(o => o.CreatedAtUtc >= fromUtc) // SQL WHERE
    .GroupBy(o => new { o.CustomerId, o.Currency })
    .Where(g => g.Count() > 1 && g.Sum(o => o.TotalAmount) >= 100m) // SQL HAVING
    .Select(g => new
    {
        g.Key.CustomerId,
        g.Key.Currency,
        OrderCount = g.Count(),
        TotalSpent = g.Sum(o => o.TotalAmount),
        LastOrderUtc = g.Max(o => o.CreatedAtUtc)
    })
    .OrderByDescending(x => x.TotalSpent)
    .ToListAsync(ct);`,
  },
  {
    title: 'Insert Entity & Child Graph (Add / SaveChangesAsync)',
    description:
      'Insert a new parent entity along with its child items in a single database round-trip.',
    category: 'Create, Update & Delete',
    efVersion: 'EF Core 6+',
    tags: 'insert create add addrange savechanges parent child',
    note: 'Use synchronous Add(entity) (AddAsync is only needed for special async key generators like HiLo). Generated IDs are populated after SaveChangesAsync.',
    code: `var order = new Order
{
    CustomerId = customerId,
    OrderNumber = "ORD-2026-0042",
    Items =
    [
        new OrderItem { ProductId = productId, Quantity = 2, UnitPrice = 29.99m }
    ]
};

dbContext.Orders.Add(order);
await dbContext.SaveChangesAsync(ct); // order.Id is now populated`,
  },
  {
    title: 'Update Entity (Tracked Load vs Partial Stub)',
    description:
      'Update an existing row either safely via tracked fetch or without a prior SELECT using Attach.',
    category: 'Create, Update & Delete',
    efVersion: 'EF Core 6+',
    tags: 'update modify attach ismodified savechanges partial',
    note: 'Avoid dbContext.Update(entity) on partial DTOs—it marks every column modified and can overwrite existing values with defaults.',
    code: `// 1. Standard tracked update (only changed columns are updated in SQL):
var order = await dbContext.Orders.FirstOrDefaultAsync(o => o.Id == orderId, ct);
if (order is null) return NotFound();

order.Status = "Shipped";
order.UpdatedAtUtc = DateTime.UtcNow;
await dbContext.SaveChangesAsync(ct);

// 2. Disconnected single-column update without a prior SELECT:
var stub = new Order { Id = orderId, Status = "Cancelled" };
dbContext.Attach(stub);
dbContext.Entry(stub).Property(o => o.Status).IsModified = true;
await dbContext.SaveChangesAsync(ct);`,
  },
  {
    title: 'Delete Single Entity (Tracked vs Stub Remove)',
    description:
      'Delete an entity after loading it for domain checks, or remove by ID without an extra SELECT.',
    category: 'Create, Update & Delete',
    efVersion: 'EF Core 6+',
    tags: 'delete remove stub savechanges soft delete',
    note: 'Stub removal throws DbUpdateConcurrencyException if the ID does not exist. For deleting many rows by predicate, use the bulk set-based delete pattern.',
    code: `// 1. Load & remove (recommended when verifying ownership/state or soft-deleting):
var order = await dbContext.Orders.FirstOrDefaultAsync(o => o.Id == orderId, ct);
if (order is null) return NotFound();

dbContext.Orders.Remove(order);
await dbContext.SaveChangesAsync(ct);

// 2. Delete by ID without a SELECT:
var stub = new Order { Id = orderId };
dbContext.Orders.Remove(stub);
await dbContext.SaveChangesAsync(ct);`,
  },
  {
    title: 'Bulk Set-Based Mutations (ExecuteUpdate / ExecuteDelete)',
    description:
      'Update or delete matching rows in a single SQL statement without loading entities into memory.',
    category: 'Create, Update & Delete',
    efVersion: 'EF Core 7+',
    tags: 'bulk update delete executeupdate executedelete setproperty performance',
    note: 'Executes immediately (no SaveChangesAsync needed) and bypasses the change tracker, SaveChanges interceptors, and concurrency tokens.',
    code: `var updated = await dbContext.Orders
    .Where(o => o.Status == "Pending" && o.CreatedAtUtc < cutoffUtc)
    .ExecuteUpdateAsync(s => s
        .SetProperty(o => o.Status, "Expired")
        .SetProperty(o => o.AttemptCount, o => o.AttemptCount + 1)
        .SetProperty(o => o.UpdatedAtUtc, DateTime.UtcNow), ct);

var deleted = await dbContext.AuditLogs
    .Where(l => l.CreatedAtUtc < retentionCutoffUtc)
    .ExecuteDeleteAsync(ct);`,
  },
  {
    title: 'Raw SQL Returning Entities (FromSql)',
    description:
      'Run a parameterized raw SQL query for mapped entities while still composing LINQ filters and sorting.',
    category: 'Raw SQL',
    efVersion: 'EF Core 7+',
    tags: 'raw sql fromsql composable interpolation parameterization',
    note: 'Interpolated values ($"...") are automatically converted into SQL parameters (@p0). Never build SQL strings with + or string.Format.',
    code: `var orders = await dbContext.Orders
    .FromSql($"""
        SELECT * FROM Orders
        WHERE CustomerId = {customerId} AND Status = {status}
        """)
    .AsNoTracking()
    .OrderByDescending(o => o.CreatedAtUtc)
    .ToListAsync(ct);`,
  },
  {
    title: 'Raw SQL for Unmapped DTOs & CTEs (SqlQuery<T>)',
    description:
      'Query CTEs, window functions, or reporting views directly into unmapped DTOs or scalar types.',
    category: 'Raw SQL',
    efVersion: 'EF Core 8+',
    tags: 'raw sql sqlquery dto scalar cte window function row_number',
    note: 'EF Core 8+ maps SqlQuery<T> to any DTO or record as long as SQL column aliases match property or constructor names.',
    code: `var latestPerCustomer = await dbContext.Database
    .SqlQuery<RankedOrderDto>($"""
        WITH Ranked AS (
            SELECT Id, CustomerId,
                   ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY CreatedAtUtc DESC) AS Rn
            FROM Orders
            WHERE TenantId = {tenantId}
        )
        SELECT Id, CustomerId FROM Ranked WHERE Rn = 1
        """)
    .ToListAsync(ct);`,
  },
  {
    title: 'Stored Procedures & Non-Query SQL (ExecuteSqlAsync)',
    description:
      'Execute parameterized INSERT, UPDATE, DELETE commands or stored procedures and read affected row counts.',
    category: 'Raw SQL',
    efVersion: 'EF Core 7+',
    tags: 'raw sql executesqlasync stored procedure command non-query',
    note: 'ExecuteSqlAsync returns the number of rows affected. If a stored procedure returns result rows, use FromSql or SqlQuery<T> instead.',
    code: `var affected = await dbContext.Database
    .ExecuteSqlAsync($"EXEC dbo.ArchiveOrders @Cutoff = {cutoffUtc}", ct);`,
  },
  {
    title: 'Explicit Database Transaction (BeginTransactionAsync)',
    description:
      'Coordinate multiple SaveChangesAsync or bulk operations in one atomic all-or-nothing transaction.',
    category: 'Transactions & Concurrency',
    efVersion: 'EF Core 6+',
    tags: 'transaction begintransaction commit rollback atomic unit of work',
    note: 'If EnableRetryOnFailure() is configured on your DbContext, wrap manual transactions with CreateExecutionStrategy().',
    code: `await using var tx = await dbContext.Database.BeginTransactionAsync(ct);
try
{
    dbContext.Orders.Add(order);
    await dbContext.SaveChangesAsync(ct);

    await dbContext.Inventory
        .Where(i => i.ProductId == order.ProductId && i.Stock >= order.Quantity)
        .ExecuteUpdateAsync(s => s.SetProperty(i => i.Stock, i => i.Stock - order.Quantity), ct);

    await tx.CommitAsync(ct);
}
catch
{
    await tx.RollbackAsync(ct);
    throw;
}`,
  },
  {
    title: 'Retry Strategy with Manual Transactions (CreateExecutionStrategy)',
    description:
      'Safely execute explicit transactions when SQL resiliency (EnableRetryOnFailure) is enabled.',
    category: 'Transactions & Concurrency',
    efVersion: 'EF Core 6+',
    tags: 'createexecutionstrategy enableretryonfailure transient retry transaction',
    note: 'Calling BeginTransactionAsync directly with EnableRetryOnFailure() throws InvalidOperationException unless wrapped in CreateExecutionStrategy().',
    code: `var strategy = dbContext.Database.CreateExecutionStrategy();

await strategy.ExecuteAsync(async () =>
{
    await using var tx = await dbContext.Database.BeginTransactionAsync(ct);
    dbContext.Orders.Add(order);
    await dbContext.SaveChangesAsync(ct);
    await tx.CommitAsync(ct);
});`,
  },
  {
    title: 'Optimistic Concurrency Handling (RowVersion)',
    description:
      'Detect conflicting concurrent edits via RowVersion and handle DbUpdateConcurrencyException cleanly.',
    category: 'Transactions & Concurrency',
    efVersion: 'EF Core 6+',
    tags: 'concurrency rowversion dbupdateconcurrencyexception conflict getdatabasevalues',
    note: 'Mark the token with builder.Property(o => o.RowVersion).IsRowVersion(). Return 409 Conflict or reload original values before retrying.',
    code: `try
{
    order.Status = newStatus;
    await dbContext.SaveChangesAsync(ct);
}
catch (DbUpdateConcurrencyException ex)
{
    var entry = ex.Entries.Single();
    var dbValues = await entry.GetDatabaseValuesAsync(ct);
    if (dbValues is null)
        return NotFound(); // Deleted by another user

    // Option A: return 409 Conflict to caller
    // Option B: entry.OriginalValues.SetValues(dbValues); then retry
    return Conflict("Record was modified by another user.");
}`,
  },
  {
    title: 'Entity Properties, Precision, Enums & Indexes (Fluent API)',
    description:
      'Configure table mapping, keys, string lengths, decimal precision, string enums, concurrency tokens, and indexes.',
    category: 'Modeling & Config',
    efVersion: 'EF Core 6+',
    tags: 'ientitytypeconfiguration fluent api haskey hasmaxlength hasprecision hasindex hasconversion rowversion',
    note: 'Always set HasPrecision(18, 2) on decimals and HasMaxLength() on indexed strings to avoid SQL Server truncation and migration warnings.',
    code: `public sealed class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> builder)
    {
        builder.ToTable("Orders");
        builder.HasKey(o => o.Id);

        builder.Property(o => o.OrderNumber).IsRequired().HasMaxLength(50);
        builder.Property(o => o.TotalAmount).HasPrecision(18, 2);
        builder.Property(o => o.Status).HasConversion<string>().HasMaxLength(32);
        builder.Property(o => o.RowVersion).IsRowVersion();

        builder.HasIndex(o => o.OrderNumber).IsUnique();
        builder.HasIndex(o => new { o.CustomerId, o.CreatedAtUtc });
    }
}`,
  },
  {
    title: 'Relationships & Delete Behavior (1-to-Many & Many-to-Many)',
    description:
      'Configure foreign keys, cascade/restrict delete rules, and many-to-many join tables in Fluent API.',
    category: 'Modeling & Config',
    efVersion: 'EF Core 6+',
    tags: 'hasone withmany hasmany usingentity foreign key ondelete deletebehavior restrict cascade',
    note: 'Use DeleteBehavior.Restrict on core business parents (like Customer -> Orders) so deleting a parent cannot silently wipe historical records.',
    code: `// 1-to-Many with explicit FK and restricted delete:
builder.HasOne(o => o.Customer)
    .WithMany(c => c.Orders)
    .HasForeignKey(o => o.CustomerId)
    .OnDelete(DeleteBehavior.Restrict);

// Many-to-Many with automatic join table:
builder.HasMany(o => o.Tags)
    .WithMany(t => t.Orders)
    .UsingEntity("OrderTags");`,
  },
  {
    title: 'Global Query Filters & Bypassing (Soft Delete / Multi-Tenant)',
    description:
      'Apply automatic soft-delete or tenant filters to all queries, and opt out explicitly for admin queries.',
    category: 'Modeling & Config',
    efVersion: 'EF Core 6+',
    tags: 'hasqueryfilter ignorequeryfilters soft delete multi tenant global filter',
    note: 'Pair unique indexes with HasFilter("[IsDeleted] = 0") so soft-deleted rows do not block new records with the same key.',
    code: `// In IEntityTypeConfiguration<Order>:
builder.HasQueryFilter(o => !o.IsDeleted);
builder.HasIndex(o => o.OrderNumber).IsUnique().HasFilter("[IsDeleted] = 0");

// Bypass the filter in admin / restore queries:
var deletedOrder = await dbContext.Orders
    .IgnoreQueryFilters()
    .FirstOrDefaultAsync(o => o.Id == orderId, ct);`,
  },
  {
    title: 'JSON Columns & Owned Value Objects (ToJson)',
    description:
      'Store nested objects or collections in a single database JSON column and query inside them with LINQ.',
    category: 'Modeling & Config',
    efVersion: 'EF Core 7+',
    tags: 'ownsone ownsmany tojson json column value object',
    note: 'Supported on SQL Server, PostgreSQL, and SQLite. Ideal for shipping addresses, settings, or metadata that do not need separate tables.',
    code: `// In IEntityTypeConfiguration<Order>:
builder.OwnsOne(o => o.ShippingAddress, nav => nav.ToJson());

// Query inside the JSON column with standard LINQ:
var nyOrders = await dbContext.Orders
    .AsNoTracking()
    .Where(o => o.ShippingAddress.City == "New York")
    .ToListAsync(ct);`,
  },
  {
    title: 'Automatic Audit Timestamps (SaveChangesInterceptor)',
    description:
      'Automatically populate CreatedAtUtc and UpdatedAtUtc on entities whenever SaveChangesAsync runs.',
    category: 'Modeling & Config',
    efVersion: 'EF Core 7+',
    tags: 'savechangesinterceptor interceptor audit createdat updatedat',
    note: 'Register once via options.AddInterceptors(new AuditInterceptor()) in AddDbContext. Bulk set-based updates bypass SaveChanges interceptors.',
    code: `public sealed class AuditInterceptor : SaveChangesInterceptor
{
    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
    {
        if (eventData.Context is null) return base.SavingChangesAsync(eventData, result, ct);

        var now = DateTime.UtcNow;
        foreach (var entry in eventData.Context.ChangeTracker.Entries<IAuditable>())
        {
            if (entry.State == EntityState.Added) entry.Entity.CreatedAtUtc = now;
            if (entry.State is EntityState.Added or EntityState.Modified) entry.Entity.UpdatedAtUtc = now;
        }
        return base.SavingChangesAsync(eventData, result, ct);
    }
}`,
  },
  {
    title: 'Inspect Generated SQL & Tag Queries (ToQueryString / TagWith)',
    description:
      'Preview the generated SQL string without executing the query, and add comments for SQL Profiler and logs.',
    category: 'Diagnostics & Perf',
    efVersion: 'EF Core 5+',
    tags: 'toquerystring tagwith debug sql logging profiler',
    note: 'Call ToQueryString() in debugging or tests to verify joins, filters, and parameterization before running against a database.',
    code: `var query = dbContext.Orders
    .AsNoTracking()
    .TagWith("OrdersController.GetRecent")
    .Where(o => o.Status == "Paid");

// Inspect exact SQL without hitting the database:
string sql = query.ToQueryString();

var results = await query.ToListAsync(ct);`,
  },
  {
    title: 'No-Tracking with Identity Resolution',
    description:
      'Deduplicate shared related entity instances in memory while keeping change tracking disabled.',
    category: 'Diagnostics & Perf',
    efVersion: 'EF Core 5+',
    tags: 'asnotrackingwithidentityresolution tracking deduplicate memory performance',
    note: 'Uses slightly more CPU than plain AsNoTracking() to maintain a temporary identity map, but avoids duplicate parent objects in large graphs.',
    code: `var orders = await dbContext.Orders
    .AsNoTrackingWithIdentityResolution()
    .Include(o => o.Customer)
    .Where(o => o.CreatedAtUtc >= fromUtc)
    .ToListAsync(ct);`,
  },
  {
    title: 'Compiled Queries for Hot Paths (EF.CompileAsyncQuery)',
    description:
      'Cache LINQ expression compilation once in a static field for queries executed at high frequency.',
    category: 'Diagnostics & Perf',
    efVersion: 'EF Core 6+',
    tags: 'compileasyncquery compiled query performance hot path',
    note: 'Best for fixed high-throughput lookups (e.g., tenant or auth lookup). Dynamic IQueryable composition cannot be precompiled.',
    code: `private static readonly Func<AppDbContext, int, Task<Customer?>> GetCustomerById =
    EF.CompileAsyncQuery((AppDbContext db, int id) =>
        db.Customers.AsNoTracking().FirstOrDefault(c => c.Id == id));

// Call without re-compiling the LINQ expression tree:
var customer = await GetCustomerById(dbContext, customerId);`,
  },
];
