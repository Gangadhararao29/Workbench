import { Component, DoCheck, Input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { copyWithSignal, downloadTextFile, formatBytes } from '../../../shared/browser-utils';
import { parseCurlCommand } from '../../../core/engines/curl-engine';
import { formatJson } from '../../../core/engines/json-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import { WorkspaceStorage } from '../../../core/workspace-storage';

export interface KeyValueItem {
  key: string;
  value: string;
  enabled: boolean;
  description?: string;
}

export interface RequestHistoryItem {
  id: string;
  method: string;
  url: string;
  timestamp: Date;
  status?: number;
  timeMs?: number;
}

export interface PresetTemplate {
  name: string;
  description: string;
  method: string;
  url: string;
  headers?: Array<{ key: string; value: string }>;
  body?: string;
}

export interface HttpEnvironment {
  id: string;
  name: string;
  variables: KeyValueItem[];
}

export interface SavedRequestItem {
  id: string;
  collection: string;
  name: string;
  method: string;
  url: string;
  headers: KeyValueItem[];
  params: KeyValueItem[];
  authType: 'none' | 'bearer' | 'basic' | 'apikey';
  bodyType: 'json' | 'text' | 'xml' | 'form';
  bodyContent: string;
  savedAt: number;
}

const HTTP_COLLECTIONS_KEY = 'workbench.http.collections';
const HTTP_ENVIRONMENTS_KEY = 'workbench.http.environments';

const DEFAULT_ENVIRONMENTS: HttpEnvironment[] = [
  {
    id: 'env-local',
    name: 'Local Dev',
    variables: [
      { key: 'baseUrl', value: 'http://localhost:5000', enabled: true },
      { key: 'apiVersion', value: 'v1', enabled: true },
    ],
  },
  {
    id: 'env-demo',
    name: 'JSONPlaceholder Demo',
    variables: [
      { key: 'baseUrl', value: 'https://jsonplaceholder.typicode.com', enabled: true },
      { key: 'userId', value: '1', enabled: true },
    ],
  },
];

@Component({
  selector: 'app-http-request-builder',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor, BrowserLimitationBanner],
  templateUrl: './http-request-builder.html',
  styleUrls: ['./http-request-builder.css']
})
export class HttpRequestBuilder implements OnInit, DoCheck {
  @Input({ required: true }) instanceId!: string;
  private toolState: ToolState | null = null;
  private stateFingerprint = '';

  constructor(
    private instanceService: InstanceService,
    private storage: WorkspaceStorage,
  ) {}

  // Request State
  method = 'GET';
  url = 'https://jsonplaceholder.typicode.com/users/1';
  methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

  // Tabs & Views
  activeRequestTab: 'params' | 'headers' | 'auth' | 'body' = 'params';
  activeResponseTab: 'body' | 'headers' | 'raw' = 'body';

  // Request Parameters & Headers
  params: KeyValueItem[] = [];
  headers: KeyValueItem[] = [
    { key: 'Accept', value: 'application/json', enabled: true },
    { key: 'Content-Type', value: 'application/json', enabled: true }
  ];

  authType: 'none' | 'bearer' | 'basic' | 'apikey' = 'none';
  authToken = '';
  authUsername = '';
  authPassword = '';
  authApiKeyName = 'X-API-Key';
  authApiKeyValue = '';
  authApiKeyLocation: 'header' | 'query' = 'header';

  // Body Configuration
  bodyType: 'json' | 'text' | 'xml' | 'form' = 'json';
  bodyContent = '{\n  "title": "foo",\n  "body": "bar",\n  "userId": 1\n}';

  // Response State
  hasResponse = signal(false);
  statusCode = signal<number | null>(null);
  statusText = signal('');
  responseTimeMs = signal<number | null>(null);
  responseSize = signal('');
  responseHeaders = signal<Array<{ key: string; value: string }>>([]);
  responseBody = signal('');
  rawResponse = signal('');
  responseLanguage = signal<'json' | 'xml' | 'html' | 'plaintext'>('json');
  errorMessage = signal('');
  loading = signal(false);

  // Quick Utilities & Feedback
  copiedCurl = signal(false);
  copiedResponse = signal(false);
  showImportModal = signal(false);
  curlImportInput = '';
  showHistoryDrawer = signal(false);
  showCollectionsDrawer = signal(false);
  showEnvDrawer = signal(false);
  history = signal<RequestHistoryItem[]>([]);
  collections = signal<SavedRequestItem[]>([]);
  environments = signal<HttpEnvironment[]>(structuredClone(DEFAULT_ENVIRONMENTS));
  activeEnvironmentId = '';
  saveCollectionName = 'General';
  saveRequestName = '';

  readonly browserLimitations = [
    'CORS: Target APIs must return Access-Control-Allow-Origin headers permitting this browser origin.',
    'Restricted headers: Browsers block modifying forbidden headers such as User-Agent, Host, Origin, Cookie, and Content-Length.',
    'Mixed content: HTTPS pages cannot call plain http:// APIs (except localhost in supported browsers).',
    'Authentication & Cookies: Cross-origin credentials/cookies require explicit server CORS support; use "Copy cURL" to test restricted APIs from a terminal.',
  ];

  readonly headerPresets: Array<{ name: string; headers: Array<{ key: string; value: string }> }> = [
    {
      name: 'JSON API',
      headers: [
        { key: 'Accept', value: 'application/json' },
        { key: 'Content-Type', value: 'application/json' },
      ],
    },
    {
      name: 'Form URL-Encoded',
      headers: [
        { key: 'Accept', value: 'application/json' },
        { key: 'Content-Type', value: 'application/x-www-form-urlencoded' },
      ],
    },
    {
      name: 'No-Cache JSON',
      headers: [
        { key: 'Accept', value: 'application/json' },
        { key: 'Cache-Control', value: 'no-cache' },
      ],
    },
  ];

  // Presets
  presets: PresetTemplate[] = [
    {
      name: 'Get User (JSONPlaceholder)',
      description: 'Fetch single user details',
      method: 'GET',
      url: 'https://jsonplaceholder.typicode.com/users/1',
      headers: [{ key: 'Accept', value: 'application/json' }]
    },
    {
      name: 'List Posts (JSONPlaceholder)',
      description: 'Query posts with query params',
      method: 'GET',
      url: 'https://jsonplaceholder.typicode.com/posts?userId=1',
      headers: [{ key: 'Accept', value: 'application/json' }]
    },
    {
      name: 'Create Post (JSONPlaceholder)',
      description: 'POST request with JSON payload',
      method: 'POST',
      url: 'https://jsonplaceholder.typicode.com/posts',
      headers: [
        { key: 'Content-Type', value: 'application/json; charset=UTF-8' },
        { key: 'Accept', value: 'application/json' }
      ],
      body: '{\n  "title": "New Workbench Post",\n  "body": "Built with Angular and Monaco Editor",\n  "userId": 1\n}'
    },
    {
      name: 'HTTPBin Echo Headers',
      description: 'Inspect request headers returned by server',
      method: 'GET',
      url: 'https://httpbin.org/headers',
      headers: [
        { key: 'Accept', value: 'application/json' },
        { key: 'X-Workbench-Client', value: 'Antigravity-IDE' }
      ]
    },
    {
      name: 'HTTPBin POST JSON',
      description: 'Echo back transmitted JSON payload',
      method: 'POST',
      url: 'https://httpbin.org/post',
      headers: [
        { key: 'Content-Type', value: 'application/json' },
        { key: 'Accept', value: 'application/json' }
      ],
      body: '{\n  "message": "Hello from HTTP Request Builder!",\n  "timestamp": ' + Date.now() + '\n}'
    }
  ];

  async ngOnInit() {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'http-request-builder');
    this.restoreToolState(this.toolState.state());
    this.stateFingerprint = JSON.stringify(this.readToolState());
    await this.loadSharedHttpStores();
  }

  private async loadSharedHttpStores(): Promise<void> {
    const [savedCols, savedEnvs] = await Promise.all([
      this.storage.getAsync<SavedRequestItem[]>(HTTP_COLLECTIONS_KEY, [], 'workspaces'),
      this.storage.getAsync<HttpEnvironment[]>(HTTP_ENVIRONMENTS_KEY, [], 'workspaces'),
    ]);
    if (Array.isArray(savedCols)) {
      this.collections.set(savedCols);
    }
    if (Array.isArray(savedEnvs) && savedEnvs.length > 0) {
      this.environments.set(savedEnvs);
    }
  }

  ngDoCheck(): void {
    this.saveToolStateIfChanged();
  }

  private readToolState(): ToolStateSnapshot {
    return structuredClone({
      input: {
        method: this.method,
        url: this.url,
        params: this.params,
        headers: this.headers,
        authToken: this.authToken,
        authUsername: this.authUsername,
        authPassword: this.authPassword,
        authApiKeyName: this.authApiKeyName,
        authApiKeyValue: this.authApiKeyValue,
        bodyContent: this.bodyContent,
        curlImportInput: this.curlImportInput,
      },
      output: {
        hasResponse: this.hasResponse(),
        statusCode: this.statusCode(),
        statusText: this.statusText(),
        responseTimeMs: this.responseTimeMs(),
        responseSize: this.responseSize(),
        responseHeaders: this.responseHeaders(),
        responseBody: this.responseBody(),
        rawResponse: this.rawResponse(),
        responseLanguage: this.responseLanguage(),
        errorMessage: this.errorMessage(),
        history: this.history(),
      },
      options: {
        activeRequestTab: this.activeRequestTab,
        activeResponseTab: this.activeResponseTab,
        authType: this.authType,
        authApiKeyLocation: this.authApiKeyLocation,
        bodyType: this.bodyType,
        activeEnvironmentId: this.activeEnvironmentId,
      },
    });
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    const input = state.input;
    const output = state.output;
    const options = state.options;
    this.method = input['method'];
    this.url = input['url'];
    this.params = input['params'] ?? [];
    this.headers = input['headers'] ?? [];
    this.authToken = input['authToken'] ?? '';
    this.authUsername = input['authUsername'] ?? '';
    this.authPassword = input['authPassword'] ?? '';
    this.authApiKeyName = input['authApiKeyName'] ?? 'X-API-Key';
    this.authApiKeyValue = input['authApiKeyValue'] ?? '';
    this.bodyContent = input['bodyContent'] ?? '';
    this.curlImportInput = input['curlImportInput'] ?? '';
    this.activeRequestTab = options['activeRequestTab'] ?? 'params';
    this.activeResponseTab = options['activeResponseTab'] ?? 'body';
    this.authType = options['authType'] ?? 'none';
    this.authApiKeyLocation = options['authApiKeyLocation'] ?? 'header';
    this.bodyType = options['bodyType'] ?? 'json';
    this.activeEnvironmentId = options['activeEnvironmentId'] ?? '';
    this.hasResponse.set(output['hasResponse'] ?? false);
    this.statusCode.set(output['statusCode'] ?? null);
    this.statusText.set(output['statusText'] ?? '');
    this.responseTimeMs.set(output['responseTimeMs'] ?? null);
    this.responseSize.set(output['responseSize'] ?? '');
    this.responseHeaders.set(output['responseHeaders'] ?? []);
    this.responseBody.set(output['responseBody'] ?? '');
    this.rawResponse.set(output['rawResponse'] ?? '');
    this.responseLanguage.set(output['responseLanguage'] ?? 'json');
    this.errorMessage.set(output['errorMessage'] ?? '');
    this.history.set((output['history'] ?? []).map((item: RequestHistoryItem) => ({
      ...item,
      timestamp: new Date(item.timestamp),
    })));
  }

  private saveToolStateIfChanged(): void {
    if (!this.toolState) return;
    const snapshot = this.readToolState();
    const fingerprint = JSON.stringify(snapshot);
    if (fingerprint === this.stateFingerprint) return;
    this.stateFingerprint = fingerprint;
    this.toolState.save(snapshot);
  }

  // --- Parameter Management ---
  onUrlInput() {
    this.extractParamsFromUrl();
  }

  extractParamsFromUrl() {
    try {
      const urlObj = new URL(this.url);
      const newParams: KeyValueItem[] = [];
      urlObj.searchParams.forEach((val, key) => {
        newParams.push({ key, value: val, enabled: true });
      });
      if (newParams.length > 0 || this.params.length > 0) {
        this.params = newParams;
      }
    } catch {
      // Invalid URL while typing, ignore
    }
  }

  syncParamsToUrl() {
    try {
      const base = this.url.split('?')[0];
      const searchParams = new URLSearchParams();
      for (const p of this.params) {
        if (p.enabled && p.key.trim()) {
          searchParams.append(p.key.trim(), p.value);
        }
      }
      const qs = searchParams.toString();
      this.url = qs ? `${base}?${qs}` : base;
    } catch {
      // Ignore
    }
  }

  addParam() {
    this.params.push({ key: '', value: '', enabled: true });
  }

  removeParam(index: number) {
    this.params.splice(index, 1);
    this.syncParamsToUrl();
  }

  clearParams() {
    this.params = [];
    this.syncParamsToUrl();
  }

  // --- Header Management ---
  addHeader() {
    this.headers.push({ key: '', value: '', enabled: true });
  }

  removeHeader(index: number) {
    this.headers.splice(index, 1);
  }

  addStandardHeader(key: string, value: string) {
    const existing = this.headers.find(h => h.key.toLowerCase() === key.toLowerCase());
    if (existing) {
      existing.value = value;
      existing.enabled = true;
    } else {
      this.headers.push({ key, value, enabled: true });
    }
  }

  applyHeaderPreset(presetName: string) {
    const preset = this.headerPresets.find((p) => p.name === presetName);
    if (!preset) return;
    for (const h of preset.headers) {
      this.addStandardHeader(h.key, h.value);
    }
  }

  // --- Environments & Variable Interpolation ---
  getActiveEnvVariables(): Record<string, string> {
    const env = this.environments().find((e) => e.id === this.activeEnvironmentId);
    if (!env) return {};
    const map: Record<string, string> = {};
    for (const v of env.variables) {
      if (v.enabled && v.key.trim()) {
        map[v.key.trim()] = v.value;
      }
    }
    return map;
  }

  resolveVariables(raw: string): string {
    if (!raw || !raw.includes('{{')) return raw;
    const vars = this.getActiveEnvVariables();
    return raw.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : match,
    );
  }

  addEnvironment() {
    const next: HttpEnvironment = {
      id: `env-${crypto.randomUUID().slice(0, 8)}`,
      name: `Environment ${this.environments().length + 1}`,
      variables: [{ key: 'baseUrl', value: 'https://api.example.com', enabled: true }],
    };
    this.environments.update((list) => [...list, next]);
    this.activeEnvironmentId = next.id;
    this.persistEnvironments();
  }

  addEnvVariable(envId: string) {
    this.environments.update((list) =>
      list.map((e) =>
        e.id === envId
          ? { ...e, variables: [...e.variables, { key: '', value: '', enabled: true }] }
          : e,
      ),
    );
    this.persistEnvironments();
  }

  removeEnvVariable(envId: string, index: number) {
    this.environments.update((list) =>
      list.map((e) =>
        e.id === envId
          ? { ...e, variables: e.variables.filter((_, i) => i !== index) }
          : e,
      ),
    );
    this.persistEnvironments();
  }

  persistEnvironments() {
    this.storage.set(HTTP_ENVIRONMENTS_KEY, this.environments(), 'workspaces');
  }

  // --- Collections Management ---
  saveToCollection() {
    const reqName = this.saveRequestName.trim() || `${this.method} ${this.url.slice(0, 40)}`;
    const colName = this.saveCollectionName.trim() || 'General';
    const item: SavedRequestItem = {
      id: crypto.randomUUID(),
      collection: colName,
      name: reqName,
      method: this.method,
      url: this.url,
      headers: structuredClone(this.headers),
      params: structuredClone(this.params),
      authType: this.authType,
      bodyType: this.bodyType,
      bodyContent: this.bodyContent,
      savedAt: Date.now(),
    };
    this.collections.update((list) => [item, ...list]);
    this.storage.set(HTTP_COLLECTIONS_KEY, this.collections(), 'workspaces');
    this.saveRequestName = '';
  }

  loadFromCollection(item: SavedRequestItem) {
    this.method = item.method;
    this.url = item.url;
    this.headers = structuredClone(item.headers);
    this.params = structuredClone(item.params);
    this.authType = item.authType;
    this.bodyType = item.bodyType;
    this.bodyContent = item.bodyContent;
    this.showCollectionsDrawer.set(false);
  }

  deleteFromCollection(id: string) {
    this.collections.update((list) => list.filter((i) => i.id !== id));
    this.storage.set(HTTP_COLLECTIONS_KEY, this.collections(), 'workspaces');
  }

  // --- Body & Formatting ---
  formatBodyJson() {
    try {
      this.bodyContent = formatJson(this.bodyContent);
    } catch (e) {
      // Do nothing if invalid JSON
    }
  }

  clearBody() {
    this.bodyContent = '';
  }

  // --- Preset Loading ---
  onPresetChange(event: Event) {
    const select = event.target as HTMLSelectElement;
    const index = parseInt(select.value, 10);
    if (!isNaN(index) && this.presets[index]) {
      this.applyPreset(this.presets[index]);
    }
    select.value = '';
  }

  applyPreset(preset: PresetTemplate) {
    this.method = preset.method;
    this.url = preset.url;
    this.headers = (preset.headers || []).map(h => ({ ...h, enabled: true }));
    if (preset.body) {
      this.bodyContent = preset.body;
      this.activeRequestTab = 'body';
    } else {
      this.activeRequestTab = 'params';
    }
    this.extractParamsFromUrl();
  }

  // --- Effective Request Calculation ---
  getEffectiveHeaders(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const h of this.headers) {
      if (h.enabled && h.key.trim()) {
        result[this.resolveVariables(h.key.trim())] = this.resolveVariables(h.value);
      }
    }

    // Apply Auth
    if (this.authType === 'bearer' && this.authToken.trim()) {
      result['Authorization'] = `Bearer ${this.resolveVariables(this.authToken.trim())}`;
    } else if (this.authType === 'basic' && (this.authUsername || this.authPassword)) {
      const credentials = btoa(
        `${this.resolveVariables(this.authUsername)}:${this.resolveVariables(this.authPassword)}`,
      );
      result['Authorization'] = `Basic ${credentials}`;
    } else if (this.authType === 'apikey' && this.authApiKeyLocation === 'header' && this.authApiKeyName.trim()) {
      result[this.resolveVariables(this.authApiKeyName.trim())] = this.resolveVariables(this.authApiKeyValue);
    }

    return result;
  }

  getEffectiveUrl(): string {
    const resolvedUrl = this.resolveVariables(this.url);
    try {
      const parsedUrl = new URL(resolvedUrl);
      if (this.authType === 'apikey' && this.authApiKeyLocation === 'query' && this.authApiKeyName.trim()) {
        parsedUrl.searchParams.set(
          this.resolveVariables(this.authApiKeyName.trim()),
          this.resolveVariables(this.authApiKeyValue),
        );
      }
      return parsedUrl.toString();
    } catch {
      return resolvedUrl;
    }
  }

  // --- Send HTTP Request ---
  async send() {
    if (!this.url.trim()) return;

    this.loading.set(true);
    this.hasResponse.set(false);
    this.errorMessage.set('');
    this.responseHeaders.set([]);

    const startTime = performance.now();

    try {
      const finalUrl = this.getEffectiveUrl();
      const effectiveHeaders = this.getEffectiveHeaders();

      const resolvedBody = this.resolveVariables(this.bodyContent);
      const options: RequestInit = {
        method: this.method,
        headers: effectiveHeaders,
        body: ['GET', 'HEAD'].includes(this.method) ? undefined : (resolvedBody || undefined)
      };

      const response = await fetch(finalUrl, options);
      const endTime = performance.now();
      const durationMs = Math.round(endTime - startTime);

      const text = await response.text();
      const sizeBytes = new Blob([text]).size;

      // Extract response headers
      const resHeaders: Array<{ key: string; value: string }> = [];
      response.headers.forEach((value, key) => {
        resHeaders.push({ key, value });
      });

      let formattedBody = text;
      let language: 'json' | 'xml' | 'html' | 'plaintext' = 'plaintext';

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('json') || (text.trim().startsWith('{') || text.trim().startsWith('['))) {
        try {
          formattedBody = formatJson(text);
          language = 'json';
        } catch {
          language = 'plaintext';
        }
      } else if (contentType.includes('html') || text.trim().startsWith('<!DOCTYPE html') || text.trim().startsWith('<html')) {
        language = 'html';
      } else if (contentType.includes('xml') || text.trim().startsWith('<?xml')) {
        language = 'xml';
      }

      this.hasResponse.set(true);
      this.statusCode.set(response.status);
      this.statusText.set(response.statusText || this.getDefaultStatusText(response.status));
      this.responseTimeMs.set(durationMs);
      this.responseSize.set(formatBytes(sizeBytes));
      this.responseHeaders.set(resHeaders);
      this.responseBody.set(formattedBody);
      this.rawResponse.set(text);
      this.responseLanguage.set(language);

      // Record History
      this.addHistoryItem(this.method, this.url, response.status, durationMs);
    } catch (err: any) {
      const endTime = performance.now();
      const durationMs = Math.round(endTime - startTime);

      this.hasResponse.set(true);
      this.statusCode.set(null);
      this.statusText.set('Network / CORS Error');
      this.responseTimeMs.set(durationMs);
      this.responseSize.set('0 B');
      this.errorMessage.set(err?.message || 'Failed to fetch. The server may be unreachable or blocking cross-origin requests (CORS).');
      this.responseBody.set(`Error: ${err?.message || 'Network request failed.'}\n\nNote: If requesting a local or private API from the browser, ensure CORS headers (Access-Control-Allow-Origin) are enabled on the server.`);
      this.responseLanguage.set('plaintext');

      this.addHistoryItem(this.method, this.url, 0, durationMs);
    } finally {
      this.loading.set(false);
    }
  }

  private addHistoryItem(method: string, url: string, status: number, timeMs: number) {
    const newItem: RequestHistoryItem = {
      id: Math.random().toString(36).substring(2, 9),
      method,
      url,
      timestamp: new Date(),
      status,
      timeMs
    };
    this.history.update(prev => [newItem, ...prev.slice(0, 19)]);
  }

  restoreFromHistory(item: RequestHistoryItem) {
    this.method = item.method;
    this.url = item.url;
    this.extractParamsFromUrl();
  }

  clearHistory() {
    this.history.set([]);
  }

  // --- cURL Export & Import ---
  copyAsCurl() {
    const finalUrl = this.getEffectiveUrl();
    const effectiveHeaders = this.getEffectiveHeaders();
    const parts: string[] = ['curl'];

    if (this.method !== 'GET') {
      parts.push(`-X ${this.method}`);
    }

    parts.push(`'${finalUrl}'`);

    for (const [k, v] of Object.entries(effectiveHeaders)) {
      parts.push(`-H '${k}: ${v}'`);
    }

    const resolvedBody = this.resolveVariables(this.bodyContent);
    if (!['GET', 'HEAD'].includes(this.method) && resolvedBody.trim()) {
      parts.push(`-d '${resolvedBody.replace(/'/g, "'\\''")}'`);
    }

    const command = parts.join(' \\\n  ');
    copyWithSignal(command, this.copiedCurl);
  }

  importCurl() {
    const raw = this.curlImportInput.trim();
    if (!raw) return;

    try {
      const parsed = parseCurlCommand(raw);
      if (parsed.url) this.url = parsed.url;
      if (parsed.method) this.method = parsed.method.toUpperCase();
      if (parsed.headers.length) {
        this.headers = parsed.headers.map((h) => ({
          key: h.name,
          value: h.value,
          enabled: true,
        }));
      }
      if (parsed.body) {
        this.bodyContent = parsed.body;
        this.activeRequestTab = 'body';
      }

      this.extractParamsFromUrl();
      this.showImportModal.set(false);
      this.curlImportInput = '';
    } catch {
      // Error handling
    }
  }

  // --- Copy & Download Utilities ---
  copyResponse() {
    copyWithSignal(this.responseBody(), this.copiedResponse);
  }

  downloadResponse() {
    const ext = this.responseLanguage() === 'json' ? 'json' : this.responseLanguage() === 'html' ? 'html' : 'txt';
    downloadTextFile(this.responseBody(), `response-${Date.now()}.${ext}`);
  }

  private getDefaultStatusText(status: number): string {
    const map: Record<number, string> = {
      200: 'OK',
      201: 'Created',
      202: 'Accepted',
      204: 'No Content',
      301: 'Moved Permanently',
      302: 'Found',
      304: 'Not Modified',
      400: 'Bad Request',
      401: 'Unauthorized',
      403: 'Forbidden',
      404: 'Not Found',
      405: 'Method Not Allowed',
      422: 'Unprocessable Entity',
      429: 'Too Many Requests',
      500: 'Internal Server Error',
      502: 'Bad Gateway',
      503: 'Service Unavailable',
      504: 'Gateway Timeout'
    };
    return map[status] || '';
  }
}
