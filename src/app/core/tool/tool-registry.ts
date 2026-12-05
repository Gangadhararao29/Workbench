import { Type } from '@angular/core';

export interface ToolDefinition<TConfig = Record<string, any>> {
  type: string;
  name: string;
  label: string;
  description: string;
  groupId: string;
  icon?: string;
  keywords?: string[];
  defaultConfig?: TConfig;
  hasSidebarOptions?: boolean;
  defaultSidebarOpen?: boolean;
  supportsMultipleTabs?: boolean;
  component?: Type<any>;
  loadComponent?: () => Promise<Type<any>>;
  loadOptionsComponent?: () => Promise<Type<any>>;
}

export interface ToolGroup {
  id: string;
  label: string;
  icon: string;
  tools: ToolDefinition[];
}

const TOOL_REGISTRY = new Map<string, ToolDefinition>();
const TOOL_COMPONENT_CACHE = new Map<string, Type<any>>();
const TOOL_COMPONENT_LOADERS = new Map<string, Promise<Type<any> | undefined>>();

export const GROUP_METADATA: Record<string, { label: string; icon: string; order: number }> = {
  json: { label: 'JSON', icon: 'data_object', order: 1 },
  sql: { label: 'SQL', icon: 'storage', order: 2 },
  dotnet: { label: 'C# / .NET', icon: 'code', order: 3 },
  api: { label: 'API', icon: 'api', order: 4 },
  frontend: { label: 'FrontEnd', icon: 'web', order: 5 },
  general: { label: 'General', icon: 'apps', order: 6 },
  references: { label: 'References', icon: 'menu_book', order: 7 },
};

export function registerTool(tool: ToolDefinition): void {
  if (!tool.label && tool.name) tool.label = tool.name;
  if (!tool.name && tool.label) tool.name = tool.label;
  TOOL_REGISTRY.set(tool.type, tool);
  if (tool.component) {
    TOOL_COMPONENT_CACHE.set(tool.type, tool.component);
  }
}

export function getToolDefinition(toolType: string): ToolDefinition | undefined {
  return TOOL_REGISTRY.get(toolType);
}

export function getAllTools(): ToolDefinition[] {
  return Array.from(TOOL_REGISTRY.values());
}

export function getToolComponent(toolType: string): Type<any> | undefined {
  return TOOL_COMPONENT_CACHE.get(toolType) ?? TOOL_REGISTRY.get(toolType)?.component;
}

export function loadToolComponent(toolType: string): Promise<Type<any> | undefined> {
  const cached = getToolComponent(toolType);
  if (cached) {
    return Promise.resolve(cached);
  }

  const inflight = TOOL_COMPONENT_LOADERS.get(toolType);
  if (inflight) {
    return inflight;
  }

  const def = TOOL_REGISTRY.get(toolType);
  if (!def?.loadComponent) {
    return Promise.resolve(undefined);
  }

  const promise = def
    .loadComponent()
    .then((comp) => {
      TOOL_COMPONENT_CACHE.set(toolType, comp);
      return comp;
    })
    .finally(() => {
      TOOL_COMPONENT_LOADERS.delete(toolType);
    });

  TOOL_COMPONENT_LOADERS.set(toolType, promise);
  return promise;
}

export function defaultConfigFor(toolType: string): Record<string, any> {
  const tool = getToolDefinition(toolType);
  if (!tool || !tool.defaultConfig) return {};
  return JSON.parse(JSON.stringify(tool.defaultConfig));
}

export function hasSidebarOptions(toolType: string): boolean {
  return getToolDefinition(toolType)?.hasSidebarOptions ?? false;
}

export function isSidebarOpenByDefault(toolType: string): boolean {
  return getToolDefinition(toolType)?.defaultSidebarOpen ?? false;
}

export function supportsMultipleTabs(toolType: string): boolean {
  return getToolDefinition(toolType)?.supportsMultipleTabs ?? true;
}

const INITIAL_TOOLS: ToolDefinition[] = [
  // API Group
  {
    type: 'http-request-builder',
    groupId: 'api',
    name: 'HTTP Client',
    label: 'HTTP Client',
    description: 'Build, send, import cURL, and organize HTTP requests.',
    keywords: [
      'http',
      'api',
      'request',
      'postman',
      'rest',
      'curl',
      'fetch',
      'client',
      'webhook',
      'headers',
      'params',
      'import curl',
      'export curl',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/api/http-request-builder/http-request-builder').then(
        (m) => m.HttpRequestBuilder,
      ),
  },
  {
    type: 'openapi-inspector',
    groupId: 'api',
    name: 'OpenAPI Viewer',
    label: 'OpenAPI Viewer',
    description:
      'Inspect endpoints and schemas from an OpenAPI document and generate cURL commands.',
    keywords: [
      'openapi',
      'swagger',
      'api',
      'endpoints',
      'spec',
      'documentation',
      'curl',
      'schema',
      'rest',
      'json',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/api/openapi-inspector/openapi-inspector').then((m) => m.OpenapiInspector),
  },
  {
    type: 'jwt-inspector',
    groupId: 'api',
    name: 'JWT Inspector',
    label: 'JWT Inspector',
    description: 'Decode, verify, build, and compare JWT headers, claims, and expiry.',
    keywords: [
      'jwt',
      'token',
      'bearer',
      'auth',
      'authentication',
      'decode',
      'claims',
      'base64',
      'header',
      'payload',
      'signature',
      'expiry',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/api/jwt-inspector/jwt-inspector').then((m) => m.JwtInspector),
  },
  {
    type: 'curl-converter',
    groupId: 'api',
    name: 'cURL Converter',
    label: 'cURL Converter',
    description: 'Convert cURL commands into application code.',
    keywords: [
      'curl',
      'bash',
      'convert',
      'http',
      'fetch',
      'c#',
      'csharp',
      'python',
      'javascript',
      'typescript',
      'request',
      'api',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/api/curl-converter/curl-converter').then((m) => m.CurlConverter),
  },
  {
    type: 'url-builder',
    groupId: 'api',
    name: 'URL Builder',
    label: 'URL Builder',
    description:
      'Parse, edit, encode, and assemble URLs and query parameters with status code reference.',
    keywords: [
      'url',
      'uri',
      'builder',
      'query',
      'params',
      'encode',
      'decode',
      'status codes',
      'http',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/api/url-builder/url-builder').then((m) => m.UrlBuilder),
  },

  // SQL Group
  {
    type: 'sql-formatter',
    groupId: 'sql',
    name: 'SQL Formatter',
    label: 'SQL Formatter',
    description: 'Format SQL queries for easier reading.',
    keywords: [
      'sql',
      'format',
      'beautify',
      'query',
      'tsql',
      'postgres',
      'mysql',
      'clean',
      'indent',
      'uppercase',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/sql/sql-formatter/sql-formatter').then((m) => m.SqlFormatter),
  },
  {
    type: 'sql-generator',
    groupId: 'sql',
    name: 'SQL Generator',
    label: 'SQL Generator',
    description: 'Parse DDL & SSMS grid data to generate CRUD SQL, batch queries & variables.',
    keywords: [
      'sql',
      'ddl',
      'crud',
      'insert',
      'update',
      'select',
      'table',
      'ssms',
      'generate',
      'batch',
      'grid',
      'values',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/sql/sql-generator/sql-generator').then((m) => m.SqlGenerator),
  },
  {
    type: 'sql-to-csharp',
    groupId: 'sql',
    name: 'SQL → C#',
    label: 'SQL → C#',
    description: 'Generate C# models from SQL definitions.',
    keywords: [
      'sql',
      'c#',
      'csharp',
      'poco',
      'model',
      'class',
      'query result',
      'convert',
      'entities',
      'dapper',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/sql/sql-to-csharp/sql-to-csharp').then((m) => m.SqlToCsharp),
  },
  {
    type: 'sql-search',
    groupId: 'sql',
    name: 'SQL Reference',
    label: 'SQL Reference',
    description: 'Search, inspect, and save SQL diagnostic & schema snippets.',
    keywords: [
      'sql',
      'search',
      'reference',
      'snippets',
      'stored procedures',
      'indexes',
      'queries',
      'cheat sheet',
      'foreign keys',
      'metadata',
      'find',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () => import('../../tools/sql/sql-search/sql-search').then((m) => m.SqlSearch),
  },

  // C# / .NET Group (includes EF Core)
  {
    type: 'csharp-to-typescript',
    groupId: 'dotnet',
    name: 'C# → TypeScript',
    label: 'C# → TypeScript',
    description: 'Convert C# classes, records, and enums into TypeScript.',
    keywords: [
      'c#',
      'csharp',
      'typescript',
      'ts',
      'interface',
      'type',
      'convert',
      'models',
      'dto',
      'enum',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/dotnet/csharp-to-typescript/csharp-to-typescript').then(
        (m) => m.CsharpToTypescript,
      ),
  },
  {
    type: 'csharp-to-json',
    groupId: 'dotnet',
    name: 'C# → JSON',
    label: 'C# → JSON',
    description: 'Create a JSON example from C# model definitions.',
    keywords: [
      'c#',
      'csharp',
      'json',
      'mock',
      'sample',
      'example',
      'generator',
      'dto',
      'model',
      'dummy data',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/dotnet/csharp-to-json/csharp-to-json').then((m) => m.CsharpToJson),
  },
  {
    type: 'csharp-formatter',
    groupId: 'dotnet',
    name: 'C# Formatter',
    label: 'C# Formatter',
    description: 'Format and tidy C# source code.',
    keywords: [
      'c#',
      'csharp',
      'format',
      'tidy',
      'beautify',
      'indent',
      'clean',
      'source code',
      'style',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/dotnet/csharp-formatter/csharp-formatter').then((m) => m.CsharpFormatter),
  },
  {
    type: 'feature-generator',
    groupId: 'dotnet',
    name: 'Feature Generator',
    label: 'Feature Generator',
    description: 'Generate a starting point for a .NET feature.',
    keywords: [
      'dotnet',
      'c#',
      'csharp',
      'scaffold',
      'clean architecture',
      'cqrs',
      'repository',
      'controller',
      'service',
      'dto',
      'api',
      'boilerplate',
      'feature',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/dotnet/feature-generator/feature-generator').then(
        (m) => m.FeatureGenerator,
      ),
  },
  {
    type: 'ef-configuration',
    groupId: 'dotnet',
    name: 'EF Entity Configuration',
    label: 'EF Entity Configuration',
    description: 'Generate Entity Framework Core Fluent API & annotations configuration.',
    keywords: [
      'entity framework',
      'ef core',
      'fluent api',
      'data annotations',
      'model builder',
      'mapping',
      'orm',
      'entity',
      'dbcontext',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/ef/ef-configuration/ef-configuration').then((m) => m.EfConfiguration),
  },
  {
    type: 'ef-migrations',
    groupId: 'dotnet',
    name: 'EF Migrations Helper',
    label: 'EF Migrations Helper',
    description:
      'Build dotnet ef CLI and Package Manager Console commands for common migration workflows.',
    keywords: [
      'entity framework',
      'ef core',
      'migrations',
      'dotnet ef',
      'database update',
      'script',
      'cli',
      'schema migration',
      'up',
      'down',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/ef/ef-migrations/ef-migrations').then((m) => m.EfMigrations),
  },
  {
    type: 'ef-dbcontext-generator',
    groupId: 'dotnet',
    name: 'EF DbContext Generator',
    label: 'EF DbContext Generator',
    description: 'Generate EF Core DbContext and entity models from C# classes or SQL DDL.',
    keywords: [
      'entity framework',
      'ef core',
      'dbcontext',
      'dbset',
      'entities',
      'scaffold',
      'sql',
      'ddl',
      'c#',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/ef/ef-dbcontext-generator/ef-dbcontext-generator').then(
        (m) => m.EfDbcontextGenerator,
      ),
  },
  {
    type: 'linq-assistant',
    groupId: 'dotnet',
    name: 'LINQ Assistant',
    label: 'LINQ Assistant',
    description: 'Translate SQL queries into EF Core LINQ and browse query patterns.',
    keywords: [
      'linq',
      'ef core',
      'sql',
      'query',
      'translate',
      'csharp',
      'c#',
      'asnotracking',
      'include',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/ef/linq-assistant/linq-assistant').then((m) => m.LinqAssistant),
  },
  {
    type: 'nuget-helper',
    groupId: 'dotnet',
    name: 'NuGet Package Helper',
    label: 'NuGet Package Helper',
    description:
      'Browse curated .NET packages and generate dotnet add package or PackageReference snippets.',
    keywords: ['nuget', 'dotnet', 'package', 'csproj', 'packagereference', 'dependencies', 'c#'],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/dotnet/nuget-helper/nuget-helper').then((m) => m.NugetHelper),
  },

  // JSON Group
  {
    type: 'json-formatter',
    groupId: 'json',
    name: 'Formatter',
    label: 'Formatter',
    description: 'Format, validate, and inspect JSON.',
    keywords: [
      'json',
      'format',
      'beautify',
      'minify',
      'pretty',
      'validate',
      'lint',
      'indent',
      'clean',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/json/json-formatter/json-formatter').then((m) => m.JsonFormatter),
  },
  {
    type: 'json-path',
    groupId: 'json',
    name: 'Path Tester',
    label: 'Path Tester',
    description: 'Test JSONPath expressions against JSON data.',
    keywords: ['json', 'path', 'jsonpath', 'query', 'filter', 'extract', 'tester', 'expression'],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () => import('../../tools/json/json-path/json-path').then((m) => m.JsonPath),
  },
  {
    type: 'json-to-typescript',
    groupId: 'json',
    name: 'JSON → TypeScript',
    label: 'JSON → TypeScript',
    description: 'Generate TypeScript types from JSON data.',
    keywords: [
      'json',
      'typescript',
      'ts',
      'interface',
      'type',
      'convert',
      'generate',
      'schema',
      'models',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/json/json-to-typescript/json-to-typescript').then(
        (m) => m.JsonToTypescript,
      ),
  },
  {
    type: 'json-to-csharp',
    groupId: 'json',
    name: 'JSON → C#',
    label: 'JSON → C#',
    description: 'Generate C# models from JSON data.',
    keywords: [
      'json',
      'c#',
      'csharp',
      'dotnet',
      'class',
      'record',
      'dto',
      'convert',
      'generate',
      'model',
      'poco',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/json/json-to-csharp/json-to-csharp').then((m) => m.JsonToCsharp),
  },
  {
    type: 'json-to-yaml',
    groupId: 'json',
    name: 'JSON ↔ YAML',
    label: 'JSON ↔ YAML',
    description: 'Convert bi-directionally between JSON and YAML.',
    keywords: [
      'json',
      'yaml',
      'yml',
      'convert',
      'converter',
      'serialization',
      'parse',
      'k8s',
      'kubernetes',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/json/json-to-yaml/json-to-yaml').then((m) => m.JsonToYaml),
  },
  {
    type: 'json-to-csv',
    groupId: 'json',
    name: 'JSON ↔ CSV',
    label: 'JSON ↔ CSV',
    description: 'Convert bi-directionally between JSON and CSV.',
    keywords: [
      'json',
      'csv',
      'tsv',
      'convert',
      'converter',
      'parse',
      'export',
      'flatten',
      'table',
      'delimiter',
      'excel',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: true,
    loadComponent: () =>
      import('../../tools/json/json-to-csv/json-to-csv').then((m) => m.JsonToCsv),
  },
  {
    type: 'xml-formatter',
    groupId: 'json',
    name: 'XML Formatter',
    label: 'XML Formatter',
    description: 'Format, minify, and validate XML documents.',
    keywords: ['xml', 'format', 'minify', 'validate', 'pretty', 'indent'],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/json/xml-formatter/xml-formatter').then((m) => m.XmlFormatter),
  },

  // FrontEnd Group
  {
    type: 'api-generator',
    groupId: 'frontend',
    name: 'API Client Generator',
    label: 'API Client Generator',
    description: 'Generate a frontend client from an API shape.',
    keywords: [
      'api',
      'client',
      'frontend',
      'fetch',
      'axios',
      'angular',
      'react',
      'vue',
      'service',
      'http',
      'rest',
      'sdk',
    ],
    hasSidebarOptions: true,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/frontend/api-generator/api-generator').then((m) => m.ApiGenerator),
  },
  {
    type: 'js-playground',
    groupId: 'frontend',
    name: 'JS Playground',
    label: 'JS Playground',
    description: 'Run sandboxed JavaScript snippets against supplied JSON or text inputs.',
    keywords: [
      'script',
      'runner',
      'js',
      'javascript',
      'playground',
      'transform',
      'eval',
      'snippet',
      'utility',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/general/script-runner/script-runner').then((m) => m.ScriptRunner),
  },
  {
    type: 'base64-codec',
    groupId: 'frontend',
    name: 'Base64 Codec',
    label: 'Base64 Codec',
    description: 'Encode and decode UTF-8 text and URL-safe Base64 strings.',
    keywords: ['base64', 'encode', 'decode', 'utf8', 'urlsafe', 'codec'],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/frontend/base64-codec/base64-codec').then((m) => m.Base64Codec),
  },
  {
    type: 'url-encoder',
    groupId: 'frontend',
    name: 'URL Encoder / Decoder',
    label: 'URL Encoder / Decoder',
    description: 'Encode and decode URLs and query components.',
    keywords: ['url', 'uri', 'encode', 'decode', 'percent', 'encodeuricomponent', 'query'],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/frontend/url-encoder/url-encoder').then((m) => m.UrlEncoder),
  },
  {
    type: 'html-escape',
    groupId: 'frontend',
    name: 'HTML Escape',
    label: 'HTML Escape',
    description: 'Escape and unescape HTML entities safely.',
    keywords: ['html', 'escape', 'unescape', 'entities', 'xss', 'encode', 'decode'],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/frontend/html-escape/html-escape').then((m) => m.HtmlEscape),
  },

  // General Group
  {
    type: 'guid-generator',
    groupId: 'general',
    name: 'GUID Generator & Converter',
    label: 'GUID Generator',
    description:
      'Generate, convert, format, and inspect GUIDs / UUIDs (v4, v7, Base64, SQL, C#, JSON).',
    keywords: [
      'guid',
      'uuid',
      'v4',
      'v7',
      'random',
      'unique',
      'identifier',
      'generate',
      'convert',
      'converter',
      'inspect',
      'base64',
      'id',
    ],
    hasSidebarOptions: false,
    supportsMultipleTabs: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/general/guid-generator/guid-generator').then((m) => m.GuidGenerator),
  },
  {
    type: 'timestamp-converter',
    groupId: 'general',
    name: 'Date / Time Converter',
    label: 'Date / Time Converter',
    description:
      'Convert Unix/Epoch timestamps, inspect timezones, and calculate date math & business days.',
    keywords: [
      'timestamp',
      'unix',
      'epoch',
      'datetime',
      'iso',
      'utc',
      'timezone',
      'date',
      'time',
      'clock',
      'milliseconds',
      'business days',
      'duration',
      'diff',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/general/timestamp-converter/timestamp-converter').then(
        (m) => m.TimestampConverter,
      ),
  },
  {
    type: 'diff',
    groupId: 'general',
    name: 'Unified Diff',
    label: 'Unified Diff',
    description: 'Compare code, JSON, OpenAPI specs, and SQL schemas side by side.',
    keywords: ['diff', 'compare', 'json', 'code', 'openapi', 'sql', 'schema', 'merge', 'patch'],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/general/unified-diff/unified-diff').then((m) => m.UnifiedDiff),
  },
  {
    type: 'regex-tester',
    groupId: 'general',
    name: 'Regex Tester',
    label: 'Regex Tester',
    description: 'Test regular expressions against sample text.',
    keywords: [
      'regex',
      'regular expression',
      'pattern',
      'test',
      'matcher',
      'match',
      'extract',
      'replace',
      'groups',
    ],
    defaultConfig: { flags: 'g', delimiter: '/' },
    hasSidebarOptions: true,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/general/regex-tester/regex-tester').then((m) => m.RegexTester),
  },
  {
    type: 'log-viewer',
    groupId: 'general',
    name: 'Log Viewer',
    label: 'Log Viewer',
    description: 'Inspect, parse, and filter structured and plain application logs.',
    keywords: [
      'logs',
      'viewer',
      'filter',
      'parse',
      'json logs',
      'tail',
      'trace',
      'debug',
      'grep',
      'events',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    loadComponent: () =>
      import('../../tools/general/log-viewer/log-viewer').then((m) => m.LogViewer),
  },
  {
    type: 'hash-generator',
    groupId: 'general',
    name: 'Hash & HMAC Generator',
    label: 'Hash & HMAC Generator',
    description: 'Compute SHA-1, SHA-256, SHA-384, SHA-512 hashes and HMAC signatures locally.',
    keywords: ['hash', 'sha256', 'sha512', 'sha1', 'hmac', 'crypto', 'digest', 'checksum'],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/general/hash-generator/hash-generator').then((m) => m.HashGenerator),
  },
  {
    type: 'cron-helper',
    groupId: 'general',
    name: 'Cron Helper',
    label: 'Cron Helper',
    description: 'Explain and preview 5-field UNIX and 6-field NCrontab/Quartz cron schedules.',
    keywords: ['cron', 'schedule', 'unix', 'quartz', 'ncrontab', 'hangfire', 'timer', 'expression'],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/general/cron-helper/cron-helper').then((m) => m.CronHelper),
  },
  {
    type: 'random-data-generator',
    groupId: 'general',
    name: 'Random Data Generator',
    label: 'Random Data Generator',
    description: 'Generate sample JSON/CSV/SQL datasets and cryptographic random tokens.',
    keywords: [
      'random',
      'mock',
      'sample',
      'dataset',
      'tokens',
      'password',
      'fake',
      'data',
      'generator',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/general/random-data-generator/random-data-generator').then(
        (m) => m.RandomDataGenerator,
      ),
  },

  // References Group
  {
    type: 'regex-library',
    groupId: 'references',
    name: 'Regex Pattern Library',
    label: 'Regex Pattern Library',
    description:
      'Browse VS Code-ready regex patterns for .NET, Frontend, SQL, web, and auth formats.',
    keywords: [
      'regex',
      'library',
      'patterns',
      'vscode',
      '.net',
      'dotnet',
      'frontend',
      'sql',
      'email',
      'uuid',
      'ipv4',
      'semver',
      'jwt',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/general/regex-library/regex-library').then((m) => m.RegexLibrary),
  },
  {
    type: 'terminal',
    groupId: 'references',
    name: 'CLI Cheatsheet',
    label: 'CLI Cheatsheet',
    description:
      'Interactive terminal command cheatsheet for Git, Docker, Kubernetes, .NET, npm, and SQL.',
    keywords: [
      'terminal',
      'cheatsheet',
      'terminal cheatsheet',
      'console',
      'cli',
      'bash',
      'shell',
      'commands',
      'curl',
      'git',
      'docker',
      'powershell',
      'snippets',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/general/terminal/terminal').then((m) => m.TerminalTool),
  },
  {
    type: 'other-tools',
    groupId: 'references',
    name: 'Other Tools',
    label: 'Other Tools',
    description:
      'Curated directory of external developer utilities, generators, converters, and web resources.',
    keywords: [
      'other',
      'tools',
      'generators',
      'resources',
      'utilities',
      'external',
      'online',
      'web',
      'links',
      'lipsum',
      'favicon',
      'mockaroo',
      'mockuphone',
      'logaster',
      'uuid',
      'guid',
      'hash',
      'sha256',
      'webcode',
      'stock',
      'images',
      'pexels',
      'unsplash',
      'freepik',
      'placeholder',
      'icons',
      'iconfinder',
      'vectors',
      'minify',
      'minifier',
      'codebeautify',
      'diffchecker',
      'diff',
      'compiler',
      'babel',
      'sass',
      'sassmeister',
      'less',
      'markdown',
      'stackedit',
      'jade',
      'pug',
      'compression',
      'compressor',
      'jpeg-optimizer',
      'tinypng',
      'validator',
      'html',
      'css',
      'w3c',
      'caniuse',
      'compatibility',
      'compat',
      'es6',
      'codepen',
      'jsfiddle',
      'liveweave',
      'replit',
      'coding',
      'editor',
      'sandbox',
      'gist',
      'pastebin',
      'snippet',
      'color',
      'design',
      'hailpixel',
      'stylifyme',
      'uigradients',
      'css3',
      'button',
      'entity',
      'responsive',
      'responsinator',
      'browser-size',
      'viewport',
      'wireframe',
      'moqups',
      'wireframe.cc',
      'mockup',
      'speed',
      'pingdom',
      'keycdn',
      'performance',
      'apis',
      'public-apis',
      'devdocs',
      'docs',
    ],
    hasSidebarOptions: false,
    defaultSidebarOpen: false,
    supportsMultipleTabs: false,
    loadComponent: () =>
      import('../../tools/other/other-tools/other-tools').then((m) => m.OtherTools),
  },
];

INITIAL_TOOLS.forEach(registerTool);

/**
 * Checks if a tool matches a search query across its label, name, description,
 * keywords, tool type, and parent group label.
 */
export function matchesToolSearch(
  tool: ToolDefinition,
  query: string,
  groupLabel?: string,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;

  const terms = normalized.split(/\s+/).filter(Boolean);
  const searchableText = [
    tool.name ?? '',
    tool.label ?? '',
    tool.description,
    tool.type,
    tool.type.replace(/-/g, ' '),
    groupLabel ?? '',
    ...(tool.keywords ?? []),
  ]
    .join(' ')
    .toLowerCase();

  return terms.every((term) => searchableText.includes(term));
}

/**
 * Returns contextual snippet/hint for search results.
 */
export function getToolSearchSnippet(tool: ToolDefinition, query: string): string {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return tool.description;

  const terms = normalized.split(/\s+/).filter(Boolean);
  const matchedKeywords = (tool.keywords ?? []).filter((kw) =>
    terms.some((t) => kw.toLowerCase().includes(t)),
  );

  const labelLower = (tool.label || tool.name || '').toLowerCase();
  const isOnlyInLabel = terms.every((t) => labelLower.includes(t));

  if (matchedKeywords.length > 0 && !isOnlyInLabel) {
    return `Matches: ${matchedKeywords.slice(0, 3).join(', ')}`;
  }
  return tool.description;
}

export function getToolGroups(): ToolGroup[] {
  const groupMap = new Map<string, ToolDefinition[]>();
  for (const tool of TOOL_REGISTRY.values()) {
    const list = groupMap.get(tool.groupId) ?? [];
    list.push(tool);
    groupMap.set(tool.groupId, list);
  }

  return Object.entries(GROUP_METADATA)
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([id, meta]) => ({
      id,
      label: meta.label,
      icon: meta.icon,
      tools: groupMap.get(id) ?? [],
    }))
    .filter((g) => g.tools.length > 0);
}

export const TOOL_GROUPS: ToolGroup[] = getToolGroups();

export function toolLabelFor(toolType: string): string {
  const tool = TOOL_REGISTRY.get(toolType);
  return tool ? tool.label || tool.name : toolType;
}

export function isValidToolType(toolType: string): boolean {
  return TOOL_REGISTRY.has(toolType);
}

export function findToolDefinition(
  toolType: string,
): { tool: ToolDefinition; group: ToolGroup } | null {
  const tool = TOOL_REGISTRY.get(toolType);
  if (!tool) return null;

  const meta = GROUP_METADATA[tool.groupId] ?? { label: tool.groupId, icon: 'apps', order: 99 };
  const group: ToolGroup = {
    id: tool.groupId,
    label: meta.label,
    icon: meta.icon,
    tools: Array.from(TOOL_REGISTRY.values()).filter((t) => t.groupId === tool.groupId),
  };

  return { tool, group };
}
