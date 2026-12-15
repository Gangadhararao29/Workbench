import { YAML_PRESETS } from '../engines/yaml-engine';
import { CSV_PRESETS } from '../engines/csv-engine';
import { SAMPLE_OPENAPI_SPEC } from '../engines/openapi-engine';
import { SAMPLE_JSON_TO_SQL } from '../engines/json-to-sql-engine';
import { SAMPLE_SQL_TO_JSON_INPUT } from '../engines/sql-to-json-engine';
import type { ToolStateSnapshot } from './tool-state';

const jsonPathSample = JSON.stringify(
  {
    users: [
      { id: 1, name: 'Ada', role: 'admin', skills: ['math', 'algorithms'] },
      { id: 2, name: 'Grace', role: 'compiler', skills: ['compilers', 'cobol'] },
    ],
    version: '1.0.0',
  },
  null,
  2,
);

const yamlPreset = YAML_PRESETS.find((preset) => preset.name === 'App Config') ?? YAML_PRESETS[0];
const csvPreset = CSV_PRESETS.find((preset) => preset.name === 'Users Directory') ?? CSV_PRESETS[0];

const defaults: Record<string, ToolStateSnapshot> = {
  'json-formatter': {
    input: { document: '{"id":1,"name":"admin","roles":["read","write"]}' },
    output: { document: '' },
    options: { indent: '2 spaces', sortKeys: false },
  },
  diff: {
    input: {
      codeOriginal: 'export function greet(name: string) {\n  return `Hello, ${name}`;\n}',
      codeModified: 'export function greet(name: string, title?: string) {\n  return `Hello, ${title ? title + " " : ""}${name}`;\n}',
      jsonLeft: '[\n  { "id": 1, "name": "Ada", "role": "admin" },\n  { "id": 2, "name": "Bob", "role": "user" }\n]',
      jsonRight: '[\n  { "id": 2, "name": "Bob", "role": "manager" },\n  { "id": 1, "name": "Ada", "role": "admin" },\n  { "id": 3, "name": "Charlie", "role": "guest" }\n]',
      openApiBase: JSON.stringify({
        openapi: '3.0.3',
        info: { title: 'Sample API', version: '1.0.0' },
        paths: {
          '/users': {
            get: { summary: 'List users', responses: { '200': { description: 'OK' } } },
            delete: { summary: 'Delete all users', responses: { '204': { description: 'Deleted' } } },
          },
        },
      }, null, 2),
      openApiTarget: JSON.stringify({
        openapi: '3.0.3',
        info: { title: 'Sample API', version: '2.0.0' },
        paths: {
          '/users': {
            get: {
              summary: 'List users',
              parameters: [{ name: 'active', in: 'query', required: false, schema: { type: 'boolean' } }],
              responses: { '200': { description: 'OK' } },
            },
          },
          '/users/{id}': {
            get: { summary: 'Get user', responses: { '200': { description: 'OK' } } },
          },
        },
      }, null, 2),
      sqlSourceDdl: 'CREATE TABLE dbo.Users (\n  Id INT IDENTITY(1,1) NOT NULL,\n  Name NVARCHAR(100) NOT NULL,\n  LegacyFlag BIT NULL,\n  CONSTRAINT PK_Users PRIMARY KEY (Id)\n);',
      sqlTargetDdl: 'CREATE TABLE dbo.Users (\n  Id INT IDENTITY(1,1) NOT NULL,\n  Name NVARCHAR(200) NOT NULL,\n  Email NVARCHAR(255) NOT NULL,\n  RoleId INT NOT NULL,\n  CONSTRAINT PK_Users PRIMARY KEY (Id),\n  CONSTRAINT FK_Users_Roles FOREIGN KEY (RoleId) REFERENCES dbo.Roles(Id)\n);\n\nCREATE TABLE dbo.Roles (\n  Id INT PRIMARY KEY,\n  Name NVARCHAR(60) NOT NULL\n);',
    },
    output: {},
    options: {
      mode: 'code',
      renderSideBySide: true,
      ignoreTrimWhitespace: true,
      codeLanguage: 'typescript',
      jsonViewMode: 'visual',
      openApiFilter: 'all',
      openApiView: 'changes',
      sqlDialect: 'tsql',
      sqlIncludeDrops: false,
      sqlWrapTx: true,
      sqlView: 'summary',
    },
  },
  'json-diff': {
    input: {
      left: '[\n  { "id": 1, "name": "Ada", "role": "admin" },\n  { "id": 2, "name": "Bob", "role": "user" }\n]',
      right: '[\n  { "id": 2, "name": "Bob", "role": "manager" },\n  { "id": 1, "name": "Ada", "role": "admin" },\n  { "id": 3, "name": "Charlie", "role": "guest" }\n]',
    },
    output: { comparedLeft: '', comparedRight: '', result: '', changeCount: null, isIdentical: false, errorMsg: null },
    options: { viewMode: 'visual', renderSideBySide: true, ignoreTrimWhitespace: false },
  },
  'json-path': {
    input: { document: jsonPathSample, path: '$.users[0].name' },
    output: { result: '', matchSummary: '', errorMsg: '' },
    options: { autoPathOnClick: false, resultType: 'value' },
  },
  'json-to-typescript': {
    input: { document: '{"id":1,"name":"Ada","active":true,"roles":["admin"]}' },
    output: { document: '' },
    options: { rootName: 'Root', outputType: 'interface' },
  },
  'json-to-csharp': {
    input: { document: '{"id":1,"name":"Ada","active":true}' },
    output: { document: '' },
    options: {
      rootName: 'Root',
      namespace: 'Workbench.Models',
      arrayType: 'list',
      outputMode: 'schema',
      variableName: '',
      useVar: true,
    },
  },
  'json-to-yaml': {
    input: { document: yamlPreset.json, activePreset: yamlPreset.name },
    output: { document: '', errorMessage: '' },
    options: {
      mode: 'json-to-yaml',
      indent: '2 spaces',
      sortKeys: false,
      quotingType: 'none',
      flowLevel: -1,
      forceQuotes: false,
      compactJson: false,
    },
  },
  'json-to-csv': {
    input: { document: csvPreset.json, activePreset: csvPreset.name },
    output: { document: '', errorMessage: '' },
    options: {
      mode: 'json-to-csv',
      delimiter: ',',
      includeHeader: true,
      flattenNested: true,
      escapeFormula: false,
      hasHeader: true,
      unflattenNested: true,
      inferTypes: true,
      trimFields: false,
      indent: '2 spaces',
      sortKeys: false,
      compactJson: false,
    },
  },
  'json-to-sql': {
    input: {
      document: SAMPLE_JSON_TO_SQL,
      tableName: 'dbo.Users',
      columns: null,
    },
    output: { document: '' },
    options: {
      dialect: 'tsql',
      activeOutputTab: 'insert',
      outputFormat: 'formatted',
      quoteIdentifiers: true,
      insertGuard: 'none',
      upsertStrategy: 'if_exists',
    },
  },
  'xml-formatter': {
    input: {
      xmlInput: '<?xml version="1.0" encoding="UTF-8"?><catalog><book id="101"><title>Clean Code</title><price>34.99</price></book></catalog>',
    },
    output: {},
    options: { indent: 2, compact: false },
  },
  'sql-formatter': {
    input: {
      document: "select id, name, email from users left join orders on orders.user_id = users.id where active = 1 and role = 'admin' order by name;",
    },
    output: { document: '' },
    options: {
      mode: 'pretty',
      dialect: 'Standard SQL',
      indent: '2 spaces',
      keywordCase: 'upper',
      dataTypeCase: 'preserve',
      functionCase: 'preserve',
      identifierCase: 'preserve',
      logicalOperatorNewline: 'before',
      expressionWidth: 50,
      linesBetweenQueries: 1,
      denseOperators: false,
      newlineBeforeSemicolon: false,
    },
  },
  'csharp-to-typescript': {
    input: {
      document: 'public class UserDto\n{\n    public int Id { get; set; }\n    public string? Name { get; set; }\n    public DateTime CreatedAt { get; set; }\n    public List<string> Roles { get; set; }\n}',
    },
    output: { document: '', error: '' },
    options: { outputType: 'interface', naming: 'camel', nullable: 'null', enumOutput: 'enum' },
  },
  'csharp-to-json': {
    input: { document: 'public class UserDto\n{\n  public int Id { get; set; }\n  public string Name { get; set; }\n  public DateTime CreatedAt { get; set; }\n  public bool IsActive { get; set; }\n}' },
    output: { document: '', error: '' },
    options: {},
  },
  'csharp-formatter': {
    input: { document: 'public class User { public int Id { get; set; } public string Name { get; set; } }' },
    output: { document: '' },
    options: { braceStyle: 'allman', indent: '4 spaces' },
  },
  'feature-generator': {
    input: {
      feature: 'Product',
      namespace: 'MyApp',
      properties: [
        { name: 'Name', type: 'string', required: true, maxLength: 200 },
        { name: 'Price', type: 'decimal', required: true },
      ],
    },
    output: { document: '' },
    options: {
      architectureStyle: 'clean',
      includeEntity: true,
      includeDto: true,
      includeRequestResponse: true,
      includeRepositoryInterface: true,
      includeRepository: true,
      includeServiceInterface: true,
      includeService: true,
      includeController: true,
      includeValidator: true,
      includeMapping: true,
      includeConfiguration: true,
      includeTests: true,
      includeFrontend: false,
      frontendFramework: 'angular',
      selectedFilePath: '',
    },
  },
  'sql-to-csharp': {
    input: {
      document: 'CREATE TABLE Users (\n  Id INT NOT NULL PRIMARY KEY,\n  Name NVARCHAR(200) NULL,\n  Balance DECIMAL(18, 2) NOT NULL,\n  CreatedAt DATETIME2 NOT NULL\n);',
    },
    output: { document: '', errorMessage: '' },
    options: { outputType: 'class', className: 'QueryResult', nullableRefTypes: true },
  },
  'sql-to-json': {
    input: {
      document: SAMPLE_SQL_TO_JSON_INPUT,
    },
    output: { document: '', errorMessage: '' },
    options: {
      firstRowAsHeaders: true,
      outputFormat: 'pretty',
    },
  },
  'sql-generator': {
    input: {
      activeInputTab: 'ddl',
      ddlInput: 'CREATE TABLE dbo.Users (\n    Id INT IDENTITY(1,1) NOT NULL,\n    Username VARCHAR(50) NOT NULL,\n    Email VARCHAR(100) NOT NULL,\n    IsActive BIT NOT NULL DEFAULT (1),\n    CreatedDate DATETIME NOT NULL DEFAULT (GETDATE()),\n    CONSTRAINT PK_Users PRIMARY KEY (Id)\n);',
      ssmsInput: 'Id\tUsername\tEmail\tIsActive\tCreatedDate\n1\tjohn_doe\tjohn.doe@example.com\t1\t2026-01-15 10:30:00',
      tableName: '',
      tableSchema: 'dbo',
      columns: null,
    },
    output: { document: '' },
    options: {
      dialect: 'tsql',
      declareVarsAtTop: true,
      guardCondition: 'none',
      includeNolock: false,
      includePagination: false,
      pageSize: 20,
      offsetValue: '@Skip',
      includeOrderBy: true,
      useSquareBrackets: true,
      softDeleteColumn: 'IsActive',
      enableSoftDelete: false,
      activeOutputTab: 'select',
      outputFormat: 'formatted',
    },
  },
  'sql-search': {
    input: { query: '', userSnippets: [] },
    output: { results: [] },
    options: { favorites: [], showFavoritesOnly: false },
  },
  'sql-query-builder': {
    input: {
      tableName: 'users',
      distinct: false,
      columns: '*',
      joins: [],
      wheres: [],
      groupBy: '',
      having: '',
      orderBys: [],
      limit: '',
      offset: '',
      dataPairs: [
        { column: 'name', value: 'Ada Lovelace' },
        { column: 'email', value: 'ada@example.com' },
        { column: 'role', value: 'admin' },
        { column: 'status', value: 'active' },
      ],
    },
    output: { document: '' },
    options: { queryType: 'select', dialect: 'standard', outputFormat: 'formatted' },
  },
  'ef-migrations': {
    input: {
      migrationName: 'AddCustomerAddressAndIndexes',
      targetMigration: '',
      fromMigration: '',
      toMigration: '',
      outputDir: 'Data/Migrations',
      connectionString: 'Server=localhost;Database=AppDb;Trusted_Connection=True;TrustServerCertificate=True;',
      runtime: 'linux-x64',
      scriptOutputFile: 'migrations.sql',
      bundleOutputFile: 'efbundle.exe',
    },
    output: { document: '' },
    options: {
      project: 'src/Infrastructure',
      startupProject: 'src/WebApi',
      contextName: 'AppDbContext',
      provider: 'Microsoft.EntityFrameworkCore.SqlServer',
      activeAction: 'add',
      cliMode: 'dotnet',
      idempotent: true,
      noBuild: false,
      verbose: false,
      force: false,
      useDataAnnotations: false,
    },
  },
  'ef-cheatsheet': {
    input: { query: '' },
    output: {},
    options: { category: 'All' },
  },
  'openapi-inspector': {
    input: { document: SAMPLE_OPENAPI_SPEC },
    output: { error: '' },
    options: {
      activeTab: 'endpoints',
      groupBy: 'tag',
      searchQuery: '',
      selectedMethod: 'ALL',
      selectedServerUrl: '',
      curlMultiline: true,
      expandedEndpoints: [],
      collapsedGroups: [],
      specEditorCollapsed: false,
    },
  },
  'http-request-builder': {
    input: {
      method: 'GET',
      url: 'https://jsonplaceholder.typicode.com/users/1',
      params: [],
      headers: [
        { key: 'Accept', value: 'application/json', enabled: true },
        { key: 'Content-Type', value: 'application/json', enabled: true },
      ],
      authToken: '',
      authUsername: '',
      authPassword: '',
      authApiKeyName: 'X-API-Key',
      authApiKeyValue: '',
      bodyContent: '{\n  "title": "foo",\n  "body": "bar",\n  "userId": 1\n}',
      formFields: [{ key: '', value: '', enabled: true }],
      curlImportInput: '',
    },
    output: {
      hasResponse: false,
      statusCode: null,
      statusText: '',
      responseTimeMs: null,
      responseSize: '',
      responseHeaders: [],
      responseBody: '',
      rawResponse: '',
      responseLanguage: 'json',
      errorMessage: '',
      history: [],
    },
    options: {
      activeRequestTab: 'params',
      activeResponseTab: 'body',
      authType: 'none',
      authApiKeyLocation: 'header',
      bodyType: 'json',
      formEncodeMode: 'urlencoded',
      timeoutMs: 15000,
    },
  },
  'jwt-inspector': {
    input: {
      inspectToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwicm9sZSI6ImFkbWluIiwiaWF0IjoxNTE2MjM5MDIyfQ.XbPfbIHMI6arZ3Y922BhjWgQzWXcXNrz0ogtVhfEd2o',
      buildAlgorithm: 'HS256',
      buildSecret: '',
      buildPayload: '{\n  "sub": "1234567890",\n  "name": "Jane Developer",\n  "email": "jane@example.com",\n  "role": "admin",\n  "iat": 0,\n  "exp": 3600\n}',
      verifyTokenInput: '',
      verifySecretInput: '',
      compareTokenA: '',
      compareTokenB: '',
    },
    output: { builtToken: '' },
    options: { activeTab: 'inspect' },
  },
  'curl-converter': {
    input: {
      document: 'curl -X GET "https://localhost:5001/api/users?status=active" \\\n  -H "Authorization: Bearer sample_jwt_token" \\\n  -H "Accept: application/json"',
    },
    output: { document: '', errorMessage: '' },
    options: { technology: 'csharp', type: 'httpclient' },
  },
  'url-builder': {
    input: {
      rawUrl: 'https://api.example.com:8443/v1/orders?status=open&page=2&sort=desc#summary',
      protocol: 'https',
      username: '',
      password: '',
      host: 'api.example.com',
      port: '8443',
      pathname: '/v1/orders',
      hash: 'summary',
      params: [
        { key: 'status', value: 'open', enabled: true },
        { key: 'page', value: '2', enabled: true },
        { key: 'sort', value: 'desc', enabled: true },
      ],
    },
    output: { builtUrl: '' },
    options: {
      encodingMode: 'rfc3986',
      trailingSlash: 'preserve',
      sortParams: false,
    },
  },
  'timestamp-converter': {
    input: {
      timestamp: Math.floor(Date.now() / 1000).toString(),
      timezoneQuery: '',
      adjYear: new Date().getFullYear(),
      adjMonth: new Date().getMonth() + 1,
      adjDay: new Date().getDate(),
      adjHour: new Date().getHours(),
      adjMinute: new Date().getMinutes(),
      adjSecond: new Date().getSeconds(),
      mathYears: 0,
      mathMonths: 0,
      mathDays: 7,
      mathHours: 0,
      mathMinutes: 0,
      mathSeconds: 0,
      diffDateA: 'now',
      diffDateB: '+7d',
      businessStart: '2026-01-05T09:00:00Z',
      businessEnd: '2026-01-16T17:30:00Z',
      businessHolidays: [],
    },
    output: {},
    options: {
      activeTab: 'convert',
      unit: 'auto',
      adjusterMode: 'local',
      mathOp: 'add',
      tickerRunning: true,
    },
  },
  'regex-tester': {
    input: {
      pattern: '(?<prefix>user|admin)-(?<id>\\d+)',
      flags: 'g',
      replacement: 'account-$<id> ($<prefix>)',
      testCases: [{ id: '1', text: 'user-108 and user-204 logged in' }],
    },
    output: {},
    options: {},
  },
  terminal: {
    input: {
      searchQuery: '',
      selectedCommandName: 'Clone Repository',
      paramValues: { repoUrl: 'https://github.com/user/repo.git' },
    },
    output: { command: 'git clone https://github.com/user/repo.git' },
    options: { activeCategory: 'git', activeLevel: 'all' },
  },
  'log-viewer': {
    input: {
      rawLogs: '{"timestamp":"2026-08-23T10:14:22.123Z","level":"INFO","message":"User login successful","userId":"user_890","ip":"192.168.1.45"}\n{"timestamp":"2026-08-23T10:14:25.456Z","level":"WARN","message":"Slow database query detected","durationMs":820,"sql":"SELECT * FROM users WHERE status = \'active\'"}\n{"timestamp":"2026-08-23T10:14:30.987Z","level":"ERROR","message":"Failed to process payment","transactionId":"tx_9921","error":"Declined by gateway","code":503}\n{"@t":"2026-08-23T10:14:33.201Z","@l":"Information","@m":"Cache warmed for tenant 4471"}\n{"severity":"ERROR","message":"Container OOMKilled","resource":{"type":"gce_instance"},"timestamp":"2026-08-23T10:14:34.500Z"}\n{"timestamp":"2026-08-23T10:14:35.002Z","level":"DEBUG","message":"Caching user profile session key","key":"session:user_890","ttl":3600}\n2026-08-23T10:15:00.111Z [ERROR] IIS Express - Connection aborted unexpectedly by remote host.\nfail: MyApp.Services.PaymentService[3]\n      System.Exception: Declined by gateway\n         at MyApp.Services.PaymentService.Charge() in /src/PaymentService.cs:line 42',
    },
    output: {},
    options: { activeLevel: 'all', searchQuery: '', selectedFormat: 'auto' },
  },
  'js-playground': {
    input: {
      inputs: '{\n  "todoId": 1\n}',
      script: 'const id = inputs.todoId || 1;\nconsole.log("Fetching todo", id);\nconst res = await fetch("https://jsonplaceholder.typicode.com/todos/" + id);\nif (!res.ok) throw new Error("HTTP error! status: " + res.status);\nconst data = await res.json();\nreturn {\n  success: true,\n  title: data.title,\n  completed: data.completed\n};',
      scriptName: 'Fetch TODO (Async Demo)',
      definition: '{\n  "name": "Fetch TODO (Async Demo)",\n  "inputs": {\n    "todoId": 1\n  },\n  "script": "const id = inputs.todoId || 1;\\nconsole.log(\\"Fetching todo\\", id);\\nconst res = await fetch(\\"https://jsonplaceholder.typicode.com/todos/\\" + id);\\nif (!res.ok) throw new Error(\\"HTTP error! status: \\" + res.status);\\nconst data = await res.json();\\nreturn {\\n  success: true,\\n  title: data.title,\\n  completed: data.completed\\n};"\n}',
    },
    output: { result: '', status: 'idle', durationMs: null, truncated: false },
    options: { inputType: 'json', timeoutMs: 5000 },
  },
  'guid-generator': {
    input: {
      count: 5,
      rawGuids: [],
      convertInput: '',
    },
    output: { result: '' },
    options: {
      activeTab: 'generate',
      version: 'v4',
      casing: 'lower',
      format: 'plain',
      hyphens: true,
      wrapper: 'none',
      convertFormat: 'sql',
      convertCasing: 'lower',
      convertHyphens: true,
      convertWrapper: 'none',
    },
  },
  'api-generator': {
    input: { resourceName: 'Product', endpoint: '/api/products', method: 'GET', sampleJson: '' },
    output: {},
    options: {
      framework: 'angular',
      pattern: 'signals-resource',
      mode: 'crud',
      includeErrorHandling: true,
      includeCancellation: true,
      includeAuth: true,
      includePagination: true,
      includeTsDoc: true,
      selectedFilePath: '',
    },
  },
  'url-encoder': {
    input: { inputText: 'https://api.example.com/search?q=hello world&tag=a+b' },
    output: {},
    options: { action: 'encode', mode: 'component', lineByLine: false },
  },
  'base64-codec': {
    input: { inputText: 'Workbench client-side developer utilities 🚀' },
    output: {},
    options: { action: 'encode', urlSafe: false, omitPadding: false },
  },
  'html-escape': {
    input: { inputText: '<div class="banner">Tom &amp; Jerry</div>' },
    output: {},
    options: { action: 'escape', includeSpaces: false },
  },
  'hash-generator': {
    input: { inputText: 'Workbench', hmacKey: '' },
    output: {},
    options: { outputFormat: 'hex', uppercase: false },
  },
  'cron-helper': {
    input: { expression: '*/15 * * * *' },
    output: {},
    options: { format: 'unix5', timeZone: 'UTC' },
  },
};

export function defaultToolStateFor(toolType: string): ToolStateSnapshot | null {
  const state = defaults[toolType];
  return state ? JSON.parse(JSON.stringify(state)) as ToolStateSnapshot : null;
}