import { capitalize } from './code-naming';

export interface ParsedHeader {
  name: string;
  value: string;
}

export interface ParsedFormData {
  key: string;
  value: string;
  isFile?: boolean;
}

export interface ParsedCurlRequest {
  raw: string;
  method: string;
  url: string;
  host: string;
  pathname: string;
  queryParams: Array<{ key: string; value: string }>;
  headers: ParsedHeader[];
  body: string;
  bodyType: 'json' | 'form-urlencoded' | 'multipart' | 'raw' | 'none';
  formData: ParsedFormData[];
  basicAuth?: { username: string; password?: string };
  insecure?: boolean;
  followRedirects?: boolean;
  compressed?: boolean;
}

export type TechnologyId =
  'csharp' | 'angular' | 'react' | 'vue' | 'vanilla-js' | 'python' | 'java';

export interface TechTypeOption {
  id: string;
  name: string;
  editorLanguage: string;
}

export interface TechnologyOption {
  id: TechnologyId;
  name: string;
  types: TechTypeOption[];
}

// Only the most commonly used HTTP library is kept per technology.
// If you need to bring back an alternative (RestSharp, Fetch for React/Vue,
// Axios/XHR for vanilla JS, HTTPX/urllib for Python, OkHttp for Java),
// see the git history for the previous generator functions.
export const TECHNOLOGIES: TechnologyOption[] = [
  {
    id: 'csharp',
    name: 'C# (.NET)',
    types: [{ id: 'httpclient', name: 'HttpClient', editorLanguage: 'csharp' }],
  },
  {
    id: 'angular',
    name: 'Angular',
    types: [
      { id: 'httpclient', name: 'HttpClient (@angular/common/http)', editorLanguage: 'typescript' },
    ],
  },
  {
    id: 'react',
    name: 'React',
    types: [
      { id: 'axios', name: 'Axios (useEffect)', editorLanguage: 'typescript' },
      { id: 'tanstack-query', name: 'TanStack Query', editorLanguage: 'typescript' },
    ],
  },
  {
    id: 'vue',
    name: 'Vue',
    types: [
      { id: 'axios', name: 'Axios (Composition API)', editorLanguage: 'html' },
      { id: 'pinia', name: 'Pinia (store action)', editorLanguage: 'typescript' },
    ],
  },
  {
    id: 'vanilla-js',
    name: 'Vanilla JS',
    types: [
      { id: 'fetch', name: 'Fetch API', editorLanguage: 'javascript' },
      { id: 'axios', name: 'Axios', editorLanguage: 'javascript' },
    ],
  },
  {
    id: 'python',
    name: 'Python',
    types: [{ id: 'requests', name: 'Requests', editorLanguage: 'python' }],
  },
  {
    id: 'java',
    name: 'Java',
    types: [{ id: 'httpclient', name: 'HttpClient (java.net.http)', editorLanguage: 'java' }],
  },
];

export interface CurlPreset {
  name: string;
  curl: string;
}

export const CURL_PRESETS: CurlPreset[] = [
  {
    name: 'GET with Bearer Auth',
    curl: `curl -X GET "https://api.example.com/v1/users?page=1&limit=10" \\
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.sample" \\
  -H "Accept: application/json"`,
  },
  {
    name: 'POST JSON Payload',
    curl: `curl -X POST "https://api.example.com/v1/users" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer token_secret_123" \\
  -d '{
    "name": "Jane Doe",
    "email": "jane.doe@example.com",
    "role": "Administrator",
    "isActive": true
  }'`,
  },
  {
    name: 'POST Form URL-Encoded',
    curl: `curl -X POST "https://auth.example.com/oauth/token" \\
  -H "Content-Type: application/x-www-form-urlencoded" \\
  -d "grant_type=client_credentials&client_id=app123&client_secret=secret456"`,
  },
  {
    name: 'PUT with Custom Headers',
    curl: `curl -X PUT "https://api.example.com/v1/settings/theme" \\
  -H "Content-Type: application/json" \\
  -H "X-Client-Version: 2.4.0" \\
  -H "X-Correlation-ID: 7b39a48f-8461-419b" \\
  -d '{"mode": "dark", "accentColor": "#6366f1"}'`,
  },
  {
    name: 'Basic Authentication',
    curl: `curl -u "admin:SuperSecretPassword!" "https://api.example.com/v1/admin/metrics" \\
  -H "Accept: application/json"`,
  },
  {
    name: 'Multipart Form Upload',
    curl: `curl -X POST "https://api.example.com/v1/documents/upload" \\
  -H "Authorization: Bearer token_123" \\
  -F "title=Monthly Report" \\
  -F "file=@/docs/financials.pdf;type=application/pdf"`,
  },
];

export function splitArguments(cmd: string, options?: { throwOnUnclosed?: boolean }): string[] {
  const args: string[] = [];
  let current = '';
  let inDoubleQuotes = false;
  let inSingleQuotes = false;
  let escaped = false;

  for (let i = 0; i < cmd.length; i++) {
    const char = cmd[i];

    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if ((char === '\\' || char === '^' || char === '`') && !inSingleQuotes && !inDoubleQuotes) {
      if (cmd[i + 1] === '\n') {
        i++;
        continue;
      }
      if (cmd[i + 1] === '\r' && cmd[i + 2] === '\n') {
        i += 2;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
    }

    if (char === '\\' && inDoubleQuotes) {
      if (cmd[i + 1] === '"' || cmd[i + 1] === '\\') {
        current += cmd[i + 1];
        i++;
        continue;
      }
      escaped = true;
      continue;
    }

    if (char === '"' && !inSingleQuotes) {
      inDoubleQuotes = !inDoubleQuotes;
      continue;
    }

    if (char === "'" && !inDoubleQuotes) {
      inSingleQuotes = !inSingleQuotes;
      continue;
    }

    if (/\s/.test(char) && !inDoubleQuotes && !inSingleQuotes) {
      if (current) {
        args.push(current);
        current = '';
      }
    } else {
      current += char;
    }
  }

  if (options?.throwOnUnclosed && (inDoubleQuotes || inSingleQuotes)) {
    throw new Error(`Unclosed ${inDoubleQuotes ? 'double' : 'single'} quote in cURL command.`);
  }

  if (current) {
    args.push(current);
  }

  return args;
}

export function parseCurlCommand(rawCommand: string): ParsedCurlRequest {
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    throw new Error('Please enter a cURL command.');
  }

  const cleaned = trimmed
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');

  const args = splitArguments(cleaned, { throwOnUnclosed: true });
  if (!args.length) {
    throw new Error('Please enter a valid cURL command.');
  }

  const optionsWithArgs = new Set([
    '-X',
    '--request',
    '-H',
    '--header',
    '-d',
    '--data',
    '--data-raw',
    '--data-binary',
    '--data-urlencode',
    '--data-ascii',
    '--json',
    '-u',
    '--user',
    '-A',
    '--user-agent',
    '-e',
    '--referer',
    '-o',
    '--output',
    '-F',
    '--form',
    '--url',
    '-m',
    '--max-time',
    '--connect-timeout',
    '-b',
    '--cookie',
    '-c',
    '--cookie-jar',
  ]);

  let method = '';
  let url = '';
  const headers: ParsedHeader[] = [];
  const bodyParts: string[] = [];
  const formData: ParsedFormData[] = [];
  let isGetWithData = false;
  let basicAuth: { username: string; password?: string } | undefined;
  let insecure = false;
  let followRedirects = false;
  let compressed = false;

  const parseHeader = (headerStr: string) => {
    const colonIndex = headerStr.indexOf(':');
    if (colonIndex !== -1) {
      const name = headerStr.substring(0, colonIndex).trim();
      const value = headerStr.substring(colonIndex + 1).trim();
      headers.push({ name, value });
    } else {
      headers.push({ name: headerStr.trim(), value: '' });
    }
  };

  const parseAuth = (authStr: string) => {
    const colonIndex = authStr.indexOf(':');
    if (colonIndex !== -1) {
      basicAuth = {
        username: authStr.substring(0, colonIndex),
        password: authStr.substring(colonIndex + 1),
      };
    } else {
      basicAuth = { username: authStr, password: '' };
    }
  };

  const parseFormField = (formStr: string) => {
    const equalIndex = formStr.indexOf('=');
    if (equalIndex !== -1) {
      const key = formStr.substring(0, equalIndex).trim();
      const val = formStr.substring(equalIndex + 1).trim();
      const isFile = val.startsWith('@');
      formData.push({ key, value: val, isFile });
    } else {
      formData.push({ key: formStr.trim(), value: '' });
    }
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (
      i === 0 &&
      (arg.toLowerCase() === 'curl' || arg.toLowerCase() === 'curl.exe' || arg === '$')
    ) {
      continue;
    }
    if (
      i === 1 &&
      args[0] === '$' &&
      (arg.toLowerCase() === 'curl' || arg.toLowerCase() === 'curl.exe')
    ) {
      continue;
    }

    if (arg === '-X' || arg === '--request') {
      method = (args[++i] || '').toUpperCase();
    } else if (arg.startsWith('-X')) {
      method = arg.substring(2).toUpperCase();
    } else if (arg.startsWith('--request=')) {
      method = arg.substring(10).toUpperCase();
    } else if (arg === '-H' || arg === '--header') {
      const val = args[++i];
      if (val) parseHeader(val);
    } else if (arg.startsWith('--header=')) {
      parseHeader(arg.substring(9));
    } else if (
      arg === '-d' ||
      arg === '--data' ||
      arg === '--data-raw' ||
      arg === '--data-binary' ||
      arg === '--data-ascii' ||
      arg === '--data-urlencode'
    ) {
      const val = args[++i] || '';
      bodyParts.push(val);
    } else if (arg.startsWith('--data=')) {
      bodyParts.push(arg.substring(7));
    } else if (arg.startsWith('--data-raw=')) {
      bodyParts.push(arg.substring(11));
    } else if (arg.startsWith('--data-binary=')) {
      bodyParts.push(arg.substring(14));
    } else if (arg.startsWith('--data-ascii=')) {
      bodyParts.push(arg.substring(13));
    } else if (arg.startsWith('--data-urlencode=')) {
      bodyParts.push(arg.substring(17));
    } else if (arg === '--json' || arg.startsWith('--json=')) {
      const jsonVal = arg === '--json' ? (args[++i] || '') : arg.substring(7);
      bodyParts.push(jsonVal);
      if (!headers.some((h) => h.name.toLowerCase() === 'content-type')) {
        headers.push({ name: 'Content-Type', value: 'application/json' });
      }
      if (!headers.some((h) => h.name.toLowerCase() === 'accept')) {
        headers.push({ name: 'Accept', value: 'application/json' });
      }
    } else if (arg === '-F' || arg === '--form') {
      const val = args[++i];
      if (val) parseFormField(val);
    } else if (arg.startsWith('--form=')) {
      parseFormField(arg.substring(7));
    } else if (arg === '-u' || arg === '--user') {
      const val = args[++i];
      if (val) parseAuth(val);
    } else if (arg.startsWith('--user=')) {
      parseAuth(arg.substring(7));
    } else if (arg === '-A' || arg === '--user-agent') {
      const val = args[++i];
      if (val) headers.push({ name: 'User-Agent', value: val });
    } else if (arg.startsWith('--user-agent=')) {
      headers.push({ name: 'User-Agent', value: arg.substring(13) });
    } else if (arg === '-e' || arg === '--referer') {
      const val = args[++i];
      if (val) headers.push({ name: 'Referer', value: val });
    } else if (arg.startsWith('--referer=')) {
      headers.push({ name: 'Referer', value: arg.substring(10) });
    } else if (arg === '-b' || arg === '--cookie') {
      const val = args[++i];
      if (val) headers.push({ name: 'Cookie', value: val });
    } else if (arg.startsWith('--cookie=')) {
      headers.push({ name: 'Cookie', value: arg.substring(9) });
    } else if (arg === '--url') {
      url = args[++i] || '';
    } else if (arg.startsWith('--url=')) {
      url = arg.substring(6);
    } else if (arg === '-G' || arg === '--get') {
      isGetWithData = true;
    } else if (arg === '-I' || arg === '--head') {
      method = 'HEAD';
    } else if (arg === '-k' || arg === '--insecure') {
      insecure = true;
    } else if (arg === '-L' || arg === '--location') {
      followRedirects = true;
    } else if (arg === '--compressed') {
      compressed = true;
    } else if (optionsWithArgs.has(arg)) {
      i++;
    }
  }

  if (!url) {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (
        i === 0 &&
        (arg.toLowerCase() === 'curl' || arg.toLowerCase() === 'curl.exe' || arg === '$')
      )
        continue;
      if (arg.startsWith('http://') || arg.startsWith('https://')) {
        url = arg;
        break;
      }
    }
  }

  if (!url) {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (
        i === 0 &&
        (arg.toLowerCase() === 'curl' || arg.toLowerCase() === 'curl.exe' || arg === '$')
      )
        continue;
      const prevArg = args[i - 1];
      if (prevArg && optionsWithArgs.has(prevArg)) {
        continue;
      }
      if (arg.startsWith('-')) {
        continue;
      }
      url = arg;
      break;
    }
  }

  if (!url) {
    throw new Error('No target URL found in cURL command. Please specify a valid URL.');
  }

  if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }

  let body = bodyParts.join('&');

  if (isGetWithData && body) {
    const separator = url.includes('?') ? '&' : '?';
    url = `${url}${separator}${body}`;
    body = '';
  }

  if (!method) {
    if (formData.length > 0 || body) {
      method = 'POST';
    } else {
      method = 'GET';
    }
  }

  if (basicAuth && !headers.some((h) => h.name.toLowerCase() === 'authorization')) {
    try {
      const creds = `${basicAuth.username}:${basicAuth.password || ''}`;
      const encoded = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(creds))) : '';
      if (encoded) {
        headers.push({ name: 'Authorization', value: `Basic ${encoded}` });
      }
    } catch {
      // ignore base64 encoding error
    }
  }

  let bodyType: 'json' | 'form-urlencoded' | 'multipart' | 'raw' | 'none' = 'none';
  if (formData.length > 0) {
    bodyType = 'multipart';
  } else if (body) {
    const contentTypeHeader =
      headers.find((h) => h.name.toLowerCase() === 'content-type')?.value.toLowerCase() || '';
    if (contentTypeHeader.includes('application/json')) {
      bodyType = 'json';
    } else if (contentTypeHeader.includes('application/x-www-form-urlencoded')) {
      bodyType = 'form-urlencoded';
    } else {
      try {
        JSON.parse(body);
        bodyType = 'json';
      } catch {
        if (body.includes('=') && !body.includes('{') && !body.includes('\n')) {
          bodyType = 'form-urlencoded';
        } else {
          bodyType = 'raw';
        }
      }
    }
  }

  let host = '';
  let pathname = '';
  const queryParams: Array<{ key: string; value: string }> = [];

  try {
    const parsedUrl = new URL(url);
    host = parsedUrl.host;
    pathname = parsedUrl.pathname;
    parsedUrl.searchParams.forEach((value, key) => {
      queryParams.push({ key, value });
    });
  } catch {
    throw new Error(`Invalid target URL "${url}" in cURL command.`);
  }

  return {
    raw: trimmed,
    method,
    url,
    host,
    pathname,
    queryParams,
    headers,
    body,
    bodyType,
    formData,
    basicAuth,
    insecure,
    followRedirects,
    compressed,
  };
}

function escapeShellDouble(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/`/g, '\\`');
}

function escapeShellSingle(value: string): string {
  return value.replace(/'/g, `'\\''`);
}

function escapeJsSingle(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function quoteDouble(value: string): string {
  return JSON.stringify(value);
}

function extractFormFileName(rawValue: string): string {
  const withoutMediaType = rawValue.replace(/;type=[^;]+/gi, '').trim();
  const baseName = withoutMediaType.split(/[\\/]/).filter(Boolean).pop();
  return baseName || 'file';
}

export function formatCurlCommand(req: ParsedCurlRequest): string {
  const lines: string[] = [`curl -X ${req.method} "${escapeShellDouble(req.url)}"`];

  for (const header of req.headers) {
    lines.push(`  -H "${escapeShellDouble(`${header.name}: ${header.value}`)}"`);
  }

  if (req.formData.length > 0) {
    for (const f of req.formData) {
      const prefix = f.isFile ? '@' : '';
      lines.push(`  -F "${escapeShellDouble(`${f.key}=${prefix}${f.value}`)}"`);
    }
  } else if (req.body) {
    if (req.bodyType === 'json') {
      try {
        const pretty = JSON.stringify(JSON.parse(req.body), null, 2);
        lines.push(`  -d '${escapeShellSingle(pretty)}'`);
      } catch {
        lines.push(`  -d '${escapeShellSingle(req.body)}'`);
      }
    } else {
      lines.push(`  -d '${escapeShellSingle(req.body)}'`);
    }
  }

  if (req.followRedirects) lines.push('  --location');
  if (req.insecure) lines.push('  --insecure');
  if (req.compressed) lines.push('  --compressed');

  return lines.join(' \\\n');
}

// ---------------------------------------------------------------------------
// Target Code Generators
// ---------------------------------------------------------------------------
export function convertParsedCurl(req: ParsedCurlRequest, tech: TechnologyId, typeId?: string): string {
  switch (tech) {
    case 'csharp':
      return generateCsharp(req);
    case 'angular':
      return generateAngular(req);
    case 'react':
      return typeId === 'tanstack-query' ? generateReactTanstackQuery(req) : generateReactAxios(req);
    case 'vue':
      return typeId === 'pinia' ? generateVuePinia(req) : generateVueAxios(req);
    case 'vanilla-js':
      return typeId === 'axios' ? generateAxios(req) : generateFetch(req);
    case 'python':
      return generatePythonRequests(req);
    case 'java':
      return generateJava(req);
    default:
      return generateCsharp(req);
  }
}

export function convertCurl(rawCommand: string, tech: TechnologyId, typeId?: string): string {
  const req = parseCurlCommand(rawCommand);
  return convertParsedCurl(req, tech, typeId);
}

function headersToMap(headers: ParsedHeader[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const h of headers) {
    map[h.name] = h.value;
  }
  return map;
}

function formatJsonBody(body: string): { isJson: boolean; formatted: string } {
  try {
    const parsed = JSON.parse(body);
    return { isJson: true, formatted: JSON.stringify(parsed, null, 2) };
  } catch {
    return { isJson: false, formatted: body };
  }
}

// C# HttpClient
export function generateCsharp(req: ParsedCurlRequest): string {
  const standardMethods: Record<string, string> = {
    GET: 'HttpMethod.Get',
    POST: 'HttpMethod.Post',
    PUT: 'HttpMethod.Put',
    DELETE: 'HttpMethod.Delete',
    PATCH: 'HttpMethod.Patch',
    HEAD: 'HttpMethod.Head',
    OPTIONS: 'HttpMethod.Options',
    TRACE: 'HttpMethod.Trace',
  };
  const httpMethodExpr =
    standardMethods[req.method.toUpperCase()] ?? `new HttpMethod(${quoteDouble(req.method.toUpperCase())})`;
  const lines: string[] = [
    `using System.Net.Http;`,
    `using System.Text;`,
    `using System.Text.Json;`,
    ``,
    `using var httpClient = new HttpClient();`,
    `using var request = new HttpRequestMessage(${httpMethodExpr}, ${quoteDouble(req.url)});`,
    ``,
  ];

  for (const h of req.headers) {
    if (h.name.toLowerCase() === 'content-type') continue;
    lines.push(`request.Headers.TryAddWithoutValidation(${quoteDouble(h.name)}, ${quoteDouble(h.value)});`);
  }

  if (req.formData.length > 0) {
    lines.push(``, `var content = new MultipartFormDataContent();`);
    for (const f of req.formData) {
      if (f.isFile) {
        const fileName = extractFormFileName(f.value);
        lines.push(
          `content.Add(new ByteArrayContent(await File.ReadAllBytesAsync("path/to/file")), ${quoteDouble(f.key)}, ${quoteDouble(fileName)});`,
        );
      } else {
        lines.push(`content.Add(new StringContent(${quoteDouble(f.value)}), ${quoteDouble(f.key)});`);
      }
    }
    lines.push(`request.Content = content;`);
  } else if (req.body) {
    const contentTypeHeader =
      req.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value || 'application/json';
    const jsonCheck = formatJsonBody(req.body);
    if (jsonCheck.isJson && !jsonCheck.formatted.includes('"""')) {
      lines.push(``, `var jsonBody = """`);
      lines.push(jsonCheck.formatted);
      lines.push(`""";`);
      lines.push(
        `request.Content = new StringContent(jsonBody, Encoding.UTF8, ${quoteDouble(contentTypeHeader)});`,
      );
    } else {
      lines.push(
        ``,
        `request.Content = new StringContent(${quoteDouble(req.body)}, Encoding.UTF8, ${quoteDouble(contentTypeHeader)});`,
      );
    }
  }

  lines.push(``, `using var response = await httpClient.SendAsync(request);`);
  lines.push(`response.EnsureSuccessStatusCode();`);
  lines.push(`var responseBody = await response.Content.ReadAsStringAsync();`);
  lines.push(`Console.WriteLine(responseBody);`);

  return lines.join('\n');
}

// JavaScript Fetch (used directly for Vanilla JS)
export function generateFetch(req: ParsedCurlRequest): string {
  const optionsObj: string[] = [`method: '${escapeJsSingle(req.method)}'`];
  const safeUrl = escapeJsSingle(req.url);

  if (req.headers.length > 0) {
    const headerObj = headersToMap(req.headers);
    optionsObj.push(`headers: ${JSON.stringify(headerObj, null, 2).replace(/\n/g, '\n  ')}`);
  }

  if (req.formData.length > 0) {
    const formLines = [
      `const formData = new FormData();`,
      ...req.formData.map((f) =>
        f.isFile
          ? `// formData.append('${escapeJsSingle(f.key)}', fileBlob, '${escapeJsSingle(extractFormFileName(f.value))}');`
          : `formData.append('${escapeJsSingle(f.key)}', '${escapeJsSingle(f.value)}');`,
      ),
    ];
    return `${formLines.join('\n')}\n\nconst response = await fetch('${safeUrl}', {\n  ${optionsObj.join(',\n  ')},\n  body: formData\n});\n\nif (!response.ok) {\n  throw new Error(\`HTTP error! status: \${response.status}\`);\n}\nconst data = await response.json();\nconsole.log(data);`;
  }

  if (req.body) {
    const jsonCheck = formatJsonBody(req.body);
    if (jsonCheck.isJson) {
      optionsObj.push(`body: JSON.stringify(${jsonCheck.formatted.replace(/\n/g, '\n  ')})`);
    } else {
      optionsObj.push(`body: ${JSON.stringify(req.body)}`);
    }
  }

  return `const response = await fetch('${safeUrl}', {\n  ${optionsObj.join(',\n  ')}\n});\n\nif (!response.ok) {\n  throw new Error(\`HTTP error! status: \${response.status}\`);\n}\nconst data = await response.json();\nconsole.log(data);`;
}

// Axios (directly selectable for Vanilla JS, and reused internally by the
// React and Vue generators below)
export function generateAxios(req: ParsedCurlRequest): string {
  const configObj: { headers?: Record<string, string> } = {};
  if (req.headers.length > 0) {
    configObj.headers = headersToMap(req.headers);
  }

  const configStr =
    Object.keys(configObj).length > 0 ? `, ${JSON.stringify(configObj, null, 2)}` : '';
  const methodLower = req.method.toLowerCase();
  const safeUrl = escapeJsSingle(req.url);

  if (req.formData.length > 0) {
    return `import axios from 'axios';\n\nconst formData = new FormData();\n${req.formData
      .map((f) =>
        f.isFile
          ? `// formData.append('${escapeJsSingle(f.key)}', fileBlob, '${escapeJsSingle(extractFormFileName(f.value))}');`
          : `formData.append('${escapeJsSingle(f.key)}', '${escapeJsSingle(f.value)}');`,
      )
      .join(
        '\n',
      )}\n\nconst response = await axios.post('${safeUrl}', formData${configStr});\nconsole.log(response.data);`;
  }

  if (req.body) {
    const jsonCheck = formatJsonBody(req.body);
    const bodyStr = jsonCheck.isJson ? jsonCheck.formatted : JSON.stringify(req.body);
    if (['post', 'put', 'patch'].includes(methodLower)) {
      return `import axios from 'axios';\n\nconst response = await axios.${methodLower}('${safeUrl}', ${bodyStr}${configStr});\nconsole.log(response.data);`;
    }
    return `import axios from 'axios';\n\nconst response = await axios({\n  method: '${escapeJsSingle(methodLower)}',\n  url: '${safeUrl}',\n  data: ${bodyStr}${configStr ? `,\n  ...${JSON.stringify(configObj)}` : ''}\n});\nconsole.log(response.data);`;
  }

  if (['get', 'delete', 'head', 'options'].includes(methodLower)) {
    return `import axios from 'axios';\n\nconst response = await axios.${methodLower}('${safeUrl}'${configStr});\nconsole.log(response.data);`;
  }

  return `import axios from 'axios';\n\nconst response = await axios({\n  method: '${escapeJsSingle(methodLower)}',\n  url: '${safeUrl}'${configStr ? `,\n  ...${JSON.stringify(configObj)}` : ''}\n});\nconsole.log(response.data);`;
}

// Angular HttpClient
export function generateAngular(req: ParsedCurlRequest): string {
  const methodLower = req.method.toLowerCase();
  const safeUrl = escapeJsSingle(req.url);
  const headerMap = headersToMap(req.headers);
  const hasHeaders = req.headers.length > 0;
  const headerCode = hasHeaders
    ? `const headers = new HttpHeaders(${JSON.stringify(headerMap, null, 2)});\n`
    : '';

  const optionsStr = hasHeaders ? `, { headers }` : '';

  if (req.formData.length > 0) {
    const formLines = req.formData
      .map((f) =>
        f.isFile
          ? `// formData.append('${escapeJsSingle(f.key)}', fileBlob, '${escapeJsSingle(extractFormFileName(f.value))}');`
          : `formData.append('${escapeJsSingle(f.key)}', '${escapeJsSingle(f.value)}');`,
      )
      .join('\n');
    return `import { HttpClient, HttpHeaders } from '@angular/common/http';\nimport { inject } from '@angular/core';\n\nconst http = inject(HttpClient);\n${headerCode}const formData = new FormData();\n${formLines}\n\nhttp.${methodLower === 'get' ? 'post' : methodLower}<any>('${safeUrl}', formData${optionsStr})\n  .subscribe({\n    next: (data) => console.log('Response:', data),\n    error: (err) => console.error('Error:', err)\n  });`;
  }

  if (req.body) {
    const jsonCheck = formatJsonBody(req.body);
    const bodyVal = jsonCheck.isJson ? jsonCheck.formatted : JSON.stringify(req.body);
    if (['post', 'put', 'patch'].includes(methodLower)) {
      return `import { HttpClient, HttpHeaders } from '@angular/common/http';\nimport { inject } from '@angular/core';\n\nconst http = inject(HttpClient);\n${headerCode}\nhttp.${methodLower}<any>('${safeUrl}', ${bodyVal}${optionsStr})\n  .subscribe({\n    next: (data) => console.log('Response:', data),\n    error: (err) => console.error('Error:', err)\n  });`;
    }
    const reqOpts = hasHeaders ? `{ body: ${bodyVal}, headers }` : `{ body: ${bodyVal} }`;
    return `import { HttpClient, HttpHeaders } from '@angular/common/http';\nimport { inject } from '@angular/core';\n\nconst http = inject(HttpClient);\n${headerCode}\nhttp.request<any>('${escapeJsSingle(req.method)}', '${safeUrl}', ${reqOpts})\n  .subscribe({\n    next: (data) => console.log('Response:', data),\n    error: (err) => console.error('Error:', err)\n  });`;
  }

  return `import { HttpClient, HttpHeaders } from '@angular/common/http';\nimport { inject } from '@angular/core';\n\nconst http = inject(HttpClient);\n${headerCode}\nhttp.${methodLower}<any>('${safeUrl}'${optionsStr})\n  .subscribe({\n    next: (data) => console.log('Response:', data),\n    error: (err) => console.error('Error:', err)\n  });`;
}

// React Axios
export function generateReactAxios(req: ParsedCurlRequest): string {
  const axiosCall = generateAxios(req).replace(/import axios from 'axios';\n\n/, '');
  return `import React, { useEffect, useState } from 'react';\nimport axios from 'axios';\n\nexport function ApiComponent() {\n  const [data, setData] = useState(null);\n  const [loading, setLoading] = useState(true);\n  const [error, setError] = useState(null);\n\n  useEffect(() => {\n    async function executeRequest() {\n      try {\n        ${axiosCall.replace(/\n/g, '\n        ')}\n        setData(response.data);\n      } catch (err) {\n        setError(err.message);\n      } finally {\n        setLoading(false);\n      }\n    }\n\n    executeRequest();\n  }, []);\n\n  if (loading) return <div>Loading...</div>;\n  if (error) return <div>Error: {error}</div>;\n  return <pre>{JSON.stringify(data, null, 2)}</pre>;\n}`;
}

// React TanStack Query
export function generateReactTanstackQuery(req: ParsedCurlRequest): string {
  const pathSegments = req.pathname.split('/').filter(Boolean);
  const lastSegment = pathSegments[pathSegments.length - 1] || 'resource';
  const cleanName = lastSegment.replace(/[^a-zA-Z0-9]/g, '');
  const resourcePascal = cleanName ? capitalize(cleanName) : 'Resource';
  const queryKeyName = cleanName ? cleanName.toLowerCase() : 'resource';
  const methodUpper = req.method.toUpperCase();
  const safeUrl = escapeJsSingle(req.url);

  const configObj: { headers?: Record<string, string> } = {};
  if (req.headers.length > 0) {
    configObj.headers = headersToMap(req.headers);
  }
  const configStr = Object.keys(configObj).length > 0 ? `, ${JSON.stringify(configObj, null, 2)}` : '';
  const methodLower = methodUpper.toLowerCase();

  if (methodUpper === 'GET') {
    return `import { useQuery } from '@tanstack/react-query';\nimport axios from 'axios';\n\nexport const useGet${resourcePascal} = () =>\n  useQuery({\n    queryKey: ['${queryKeyName}'],\n    queryFn: () => axios.get('${safeUrl}'${configStr}).then(res => res.data),\n  });\n`;
  }

  const isBodyMethod = ['POST', 'PUT', 'PATCH'].includes(methodUpper);
  let axiosCall = `axios.${methodLower}('${safeUrl}'${configStr})`;
  if (isBodyMethod) {
    if (req.body) {
      const jsonCheck = formatJsonBody(req.body);
      const bodyVal = jsonCheck.isJson ? jsonCheck.formatted : JSON.stringify(req.body);
      axiosCall = `axios.${methodLower}('${safeUrl}', variables ?? ${bodyVal}${configStr})`;
    } else {
      axiosCall = `axios.${methodLower}('${safeUrl}', variables${configStr})`;
    }
  }

  return `import { useMutation, useQueryClient } from '@tanstack/react-query';\nimport axios from 'axios';\n\nexport const use${resourcePascal}Mutation = () => {\n  const queryClient = useQueryClient();\n  return useMutation({\n    mutationFn: (variables?: any) => ${axiosCall}.then(res => res.data),\n    onSuccess: () => {\n      queryClient.invalidateQueries({ queryKey: ['${queryKeyName}'] });\n    },\n  });\n};\n`;
}

// Vue Axios
export function generateVueAxios(req: ParsedCurlRequest): string {
  const axiosCall = generateAxios(req).replace(/import axios from 'axios';\n\n/, '');
  return `<script setup>\nimport { ref, onMounted } from 'vue';\nimport axios from 'axios';\n\nconst data = ref(null);\nconst loading = ref(true);\nconst error = ref(null);\n\nonMounted(async () => {\n  try {\n    ${axiosCall.replace(/\n/g, '\n    ')}\n    data.value = response.data;\n  } catch (err) {\n    error.value = err.message;\n  } finally {\n    loading.value = false;\n  }\n});\n</script>\n\n<template>\n  <div v-if="loading">Loading...</div>\n  <div v-else-if="error">Error: {{ error }}</div>\n  <pre v-else>{{ JSON.stringify(data, null, 2) }}</pre>\n</template>`;
}

// Vue Pinia
export function generateVuePinia(req: ParsedCurlRequest): string {
  const pathSegments = req.pathname.split('/').filter(Boolean);
  const lastSegment = pathSegments[pathSegments.length - 1] || 'items';
  const cleanName = lastSegment.replace(/[^a-zA-Z0-9]/g, '');
  const resourcePascal = cleanName ? capitalize(cleanName) : 'Item';
  const storeId = cleanName ? cleanName.toLowerCase() : 'item';
  const methodUpper = req.method.toUpperCase();
  const methodLower = methodUpper.toLowerCase();
  const safeUrl = escapeJsSingle(req.url);

  const configObj: { headers?: Record<string, string> } = {};
  if (req.headers.length > 0) {
    configObj.headers = headersToMap(req.headers);
  }
  const configStr = Object.keys(configObj).length > 0 ? `, ${JSON.stringify(configObj, null, 2)}` : '';

  let axiosCall = `await axios.${methodLower}('${safeUrl}'${configStr})`;
  if (['POST', 'PUT', 'PATCH'].includes(methodUpper)) {
    if (req.body) {
      const jsonCheck = formatJsonBody(req.body);
      const bodyVal = jsonCheck.isJson ? jsonCheck.formatted : JSON.stringify(req.body);
      axiosCall = `await axios.${methodLower}('${safeUrl}', payload ?? ${bodyVal}${configStr})`;
    } else {
      axiosCall = `await axios.${methodLower}('${safeUrl}', payload${configStr})`;
    }
  }

  const actionName = methodUpper === 'GET' ? `fetch${resourcePascal}` : `execute${resourcePascal}`;
  const paramSig = ['POST', 'PUT', 'PATCH'].includes(methodUpper) ? `payload?: any` : ``;

  return `import { defineStore } from 'pinia';\nimport { ref } from 'vue';\nimport axios from 'axios';\n\nexport const use${resourcePascal}Store = defineStore('${storeId}', () => {\n  const data = ref<any>(null);\n  const loading = ref<boolean>(false);\n  const error = ref<string | null>(null);\n\n  async function ${actionName}(${paramSig}) {\n    loading.value = true;\n    error.value = null;\n    try {\n      const response = ${axiosCall};\n      data.value = response.data;\n      return response.data;\n    } catch (err: any) {\n      error.value = err.message || 'Request failed';\n      throw err;\n    } finally {\n      loading.value = false;\n    }\n  }\n\n  return {\n    data,\n    loading,\n    error,\n    ${actionName},\n  };\n});\n`;
}

// Python Requests
export function generatePythonRequests(req: ParsedCurlRequest): string {
  const lines: string[] = [`import requests`, ``];
  const methodLower = req.method.toLowerCase();

  const headerLines: string[] = [];
  if (req.headers.length > 0) {
    headerLines.push(`headers = {`);
    for (const h of req.headers) {
      headerLines.push(`    ${quoteDouble(h.name)}: ${quoteDouble(h.value)},`);
    }
    headerLines.push(`}`);
  }

  const callArgs: string[] = [quoteDouble(req.url)];
  if (req.headers.length > 0) {
    callArgs.push(`headers=headers`);
  }

  if (req.formData.length > 0) {
    lines.push(`files = {`);
    for (const f of req.formData) {
      if (f.isFile) {
        lines.push(`    ${quoteDouble(f.key)}: open("path/to/file", "rb"),`);
      } else {
        lines.push(`    ${quoteDouble(f.key)}: (None, ${quoteDouble(f.value)}),`);
      }
    }
    lines.push(`}`);
    callArgs.push(`files=files`);
  } else if (req.body) {
    const jsonCheck = formatJsonBody(req.body);
    if (jsonCheck.isJson) {
      lines.push(`payload = ${jsonCheck.formatted}`);
      callArgs.push(`json=payload`);
    } else {
      lines.push(`payload = ${quoteDouble(req.body)}`);
      callArgs.push(`data=payload`);
    }
  }

  if (headerLines.length > 0) {
    lines.push(headerLines.join('\n'));
  }

  lines.push(``, `response = requests.${methodLower}(${callArgs.join(', ')})`);
  lines.push(`response.raise_for_status()`);
  lines.push(`print(response.json())`);

  return lines.join('\n');
}

// Java HttpClient (java.net.http)
export function generateJava(req: ParsedCurlRequest): string {
  const lines: string[] = [
    `import java.net.URI;`,
    `import java.net.http.HttpClient;`,
    `import java.net.http.HttpRequest;`,
    `import java.net.http.HttpResponse;`,
    ``,
    `public class App {`,
    `    public static void main(String[] args) throws Exception {`,
    `        HttpClient client = HttpClient.newHttpClient();`,
    `        HttpRequest.Builder builder = HttpRequest.newBuilder()`,
    `            .uri(URI.create(${quoteDouble(req.url)}));`,
  ];

  for (const h of req.headers) {
    lines.push(`        builder.header(${quoteDouble(h.name)}, ${quoteDouble(h.value)});`);
  }

  if (req.body) {
    lines.push(
      `        builder.method(${quoteDouble(req.method)}, HttpRequest.BodyPublishers.ofString(${JSON.stringify(req.body)}));`,
    );
  } else {
    lines.push(`        builder.method(${quoteDouble(req.method)}, HttpRequest.BodyPublishers.noBody());`);
  }

  lines.push(
    `        HttpRequest request = builder.build();`,
    `        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());`,
    `        System.out.println(response.body());`,
    `    }`,
    `}`,
  );

  return lines.join('\n');
}
