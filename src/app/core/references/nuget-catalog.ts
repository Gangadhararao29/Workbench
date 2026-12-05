export type NugetCategory =
  | 'All'
  | 'EF Core'
  | 'Validation & Mapping'
  | 'API & OpenAPI'
  | 'Logging & Observability'
  | 'Testing'
  | 'Resilience & Caching';

export interface NugetPackageEntry {
  id: string;
  category: Exclude<NugetCategory, 'All'>;
  description: string;
  versions: { net8: string; net9: string; net10: string };
  tags: string[];
}

export const NUGET_CATALOG: NugetPackageEntry[] = [
  {
    id: 'Microsoft.EntityFrameworkCore',
    category: 'EF Core',
    description: 'Core Entity Framework Core object-relational mapper.',
    versions: { net8: '8.0.11', net9: '9.0.2', net10: '10.0.0' },
    tags: ['ef', 'orm', 'dbcontext'],
  },
  {
    id: 'Microsoft.EntityFrameworkCore.SqlServer',
    category: 'EF Core',
    description: 'SQL Server & Azure SQL database provider for EF Core.',
    versions: { net8: '8.0.11', net9: '9.0.2', net10: '10.0.0' },
    tags: ['sqlserver', 'ef', 'provider'],
  },
  {
    id: 'Npgsql.EntityFrameworkCore.PostgreSQL',
    category: 'EF Core',
    description: 'PostgreSQL provider for Entity Framework Core.',
    versions: { net8: '8.0.11', net9: '9.0.3', net10: '10.0.0' },
    tags: ['postgres', 'npgsql', 'ef'],
  },
  {
    id: 'Microsoft.EntityFrameworkCore.Design',
    category: 'EF Core',
    description: 'Design-time tools for dotnet ef migrations and scaffolding.',
    versions: { net8: '8.0.11', net9: '9.0.2', net10: '10.0.0' },
    tags: ['migrations', 'cli', 'design'],
  },
  {
    id: 'FluentValidation.DependencyInjectionExtensions',
    category: 'Validation & Mapping',
    description: 'FluentValidation library with IServiceCollection registration.',
    versions: { net8: '11.11.0', net9: '11.11.0', net10: '11.11.0' },
    tags: ['validation', 'dto', 'rules'],
  },
  {
    id: 'Mapster',
    category: 'Validation & Mapping',
    description: 'Fast convention-based object-to-object mapper.',
    versions: { net8: '7.4.0', net9: '7.4.0', net10: '7.4.0' },
    tags: ['mapping', 'dto'],
  },
  {
    id: 'Scalar.AspNetCore',
    category: 'API & OpenAPI',
    description: 'Modern interactive OpenAPI / API reference UI for ASP.NET Core.',
    versions: { net8: '1.2.72', net9: '2.0.14', net10: '2.0.14' },
    tags: ['openapi', 'swagger', 'docs'],
  },
  {
    id: 'Microsoft.AspNetCore.OpenApi',
    category: 'API & OpenAPI',
    description: 'Built-in OpenAPI document generation for ASP.NET Core.',
    versions: { net8: '8.0.11', net9: '9.0.2', net10: '10.0.0' },
    tags: ['openapi', 'minimal-api'],
  },
  {
    id: 'Serilog.AspNetCore',
    category: 'Logging & Observability',
    description: 'Structured diagnostic logging sink and middleware for ASP.NET Core.',
    versions: { net8: '8.0.3', net9: '9.0.0', net10: '9.0.0' },
    tags: ['logging', 'structured', 'serilog'],
  },
  {
    id: 'OpenTelemetry.Extensions.Hosting',
    category: 'Logging & Observability',
    description: 'Distributed tracing and metrics instrumentation for .NET.',
    versions: { net8: '1.11.1', net9: '1.11.1', net10: '1.11.1' },
    tags: ['otel', 'tracing', 'metrics'],
  },
  {
    id: 'xunit',
    category: 'Testing',
    description: 'Unit testing framework for .NET.',
    versions: { net8: '2.9.3', net9: '2.9.3', net10: '2.9.3' },
    tags: ['test', 'unit'],
  },
  {
    id: 'NSubstitute',
    category: 'Testing',
    description: 'Friendly mocking library for .NET unit tests.',
    versions: { net8: '5.3.0', net9: '5.3.0', net10: '5.3.0' },
    tags: ['mock', 'test'],
  },
  {
    id: 'Microsoft.Extensions.Http.Resilience',
    category: 'Resilience & Caching',
    description: 'Polly-backed retry, circuit breaker, and timeout handlers for HttpClient.',
    versions: { net8: '8.10.0', net9: '9.2.0', net10: '9.2.0' },
    tags: ['polly', 'retry', 'http'],
  },
  {
    id: 'Microsoft.Extensions.Caching.Hybrid',
    category: 'Resilience & Caching',
    description: 'Two-level L1/L2 cache with stampede protection.',
    versions: { net8: '9.2.0', net9: '9.2.0', net10: '9.2.0' },
    tags: ['cache', 'redis'],
  },
];

export interface ParsedCsprojPackage {
  include: string;
  version: string;
}

export function parseCsprojPackages(xml: string): ParsedCsprojPackage[] {
  const results: ParsedCsprojPackage[] = [];
  const regex = /<PackageReference\s+[^>]*Include="([^"]+)"[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(xml)) !== null) {
    const tag = m[0];
    const verMatch = tag.match(/Version="([^"]+)"/i);
    results.push({
      include: m[1],
      version: verMatch ? verMatch[1] : '(central / unspecified)',
    });
  }
  return results;
}

