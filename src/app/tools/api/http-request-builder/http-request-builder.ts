import { Component, DoCheck, ElementRef, Input, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { HighlightedCode } from '../../../shared/highlighted-code/highlighted-code';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import {
  copyWithSignal,
  downloadBlobFile,
  downloadTextFile,
  formatBytes,
} from '../../../shared/browser-utils';
import { parseCurlCommand } from '../../../core/engines/curl-engine';
import { formatJson } from '../../../core/engines/json-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import { WorkspaceStorage } from '../../../core/workspace-storage';
import { ActiveOperationsService } from '../../../core/active-operations.service';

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
  authToken?: string;
  authUsername?: string;
  authPassword?: string;
  authApiKeyName?: string;
  authApiKeyValue?: string;
  authApiKeyLocation?: 'header' | 'query';
  bodyType: 'json' | 'text' | 'xml' | 'form';
  bodyContent: string;
  formEncodeMode?: 'urlencoded' | 'multipart';
  formFields?: KeyValueItem[];
  timeoutMs?: number;
  savedAt: number;
}

const HTTP_COLLECTIONS_KEY = 'workbench.http.collections';
const HTTP_ENVIRONMENTS_KEY = 'workbench.http.environments';
const MAX_EDITOR_PREVIEW_CHARS = 512 * 1024;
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
  imports: [FormsModule, MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor, HighlightedCode, BrowserLimitationBanner],
  templateUrl: './http-request-builder.html',
  styleUrls: ['./http-request-builder.css']
})
export class HttpRequestBuilder implements OnInit, DoCheck, OnDestroy {
  @Input({ required: true }) instanceId!: string;
  @ViewChild('minimizeRequestBtn') minimizeRequestBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('expandRequestBtn') expandRequestBtn?: ElementRef<HTMLButtonElement>;
  private toolState: ToolState | null = null;
  private stateFingerprint = '';
  private activeAbortController: AbortController | null = null;
  private endActiveRequestOp: (() => void) | null = null;
  private readonly activeOps = inject(ActiveOperationsService, { optional: true });
  private activeRequestSeq = 0;
  private destroyed = false;
  private lastBinaryBlob: Blob | null = null;
  private lastBinaryFilename = '';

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
  requestCollapsed = signal(false);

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
  formEncodeMode: 'urlencoded' | 'multipart' = 'urlencoded';
  formFields: KeyValueItem[] = [{ key: '', value: '', enabled: true }];
  timeoutMs = 15000;
  readonly timeoutOptions = [
    { value: 5000, label: '5s timeout' },
    { value: 15000, label: '15s timeout' },
    { value: 30000, label: '30s timeout' },
    { value: 60000, label: '60s timeout' },
    { value: 0, label: 'No timeout' },
  ];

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
  responseTruncated = signal(false);
  isBinaryResponse = signal(false);
  errorMessage = signal('');
  errorKind = signal<'none' | 'cors' | 'timeout' | 'cancelled' | 'invalid-url' | 'network'>('none');
  loading = signal(false);

  // Quick Utilities & Feedback
  copiedCurl = signal(false);
  copiedResponse = signal(false);
  showImportModal = signal(false);
  curlImportInput = '';
  curlImportError = signal('');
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
    'CORS: Cross-origin targets must respond with Access-Control-Allow-Origin (and Access-Control-Allow-Headers / Methods on preflight OPTIONS) permitting this origin.',
    'Exposed Headers: Browsers hide non-CORS-safelisted response headers unless the server sends Access-Control-Expose-Headers.',
    'Restricted Headers: Browsers silently block forbidden headers such as User-Agent, Host, Origin, Cookie, and Content-Length.',
    'Mixed Content: HTTPS pages cannot call plain http:// APIs (except localhost in supported browsers). Use "Copy cURL" to run restricted requests from a terminal.',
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
    const savedState = this.toolState.state();
    this.restoreToolState(savedState);
    const sanitizedState = this.readToolState();
    this.stateFingerprint = JSON.stringify(sanitizedState);
    if (JSON.stringify(savedState) !== this.stateFingerprint) {
      this.toolState.save(sanitizedState);
    }
    await this.loadSharedHttpStores();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.activeRequestSeq++;
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    this.endActiveRequestOp?.();
    this.endActiveRequestOp = null;
  }

  private async loadSharedHttpStores(): Promise<void> {
    try {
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
    } catch {
      // Keep default collections/environments if storage read fails; WorkspaceStorage records warning.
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
        formFields: this.formFields,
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
        formEncodeMode: this.formEncodeMode,
        timeoutMs: this.timeoutMs,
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
    this.params = Array.isArray(input['params']) ? structuredClone(input['params']) : [];
    this.headers = Array.isArray(input['headers']) ? structuredClone(input['headers']) : [];
    this.authToken = input['authToken'] ?? '';
    this.authUsername = input['authUsername'] ?? '';
    this.authPassword = input['authPassword'] ?? '';
    this.authApiKeyName = input['authApiKeyName'] ?? 'X-API-Key';
    this.authApiKeyValue = input['authApiKeyValue'] ?? '';
    this.bodyContent = input['bodyContent'] ?? '';
    this.formFields = Array.isArray(input['formFields']) && input['formFields'].length > 0
      ? structuredClone(input['formFields'])
      : [{ key: '', value: '', enabled: true }];
    this.curlImportInput = input['curlImportInput'] ?? '';
    this.activeRequestTab = options['activeRequestTab'] ?? 'params';
    this.activeResponseTab = options['activeResponseTab'] ?? 'body';
    this.authType = options['authType'] ?? 'none';
    this.authApiKeyLocation = options['authApiKeyLocation'] ?? 'header';
    this.bodyType = options['bodyType'] ?? 'json';
    this.formEncodeMode = options['formEncodeMode'] ?? 'urlencoded';
    this.timeoutMs = typeof options['timeoutMs'] === 'number' ? options['timeoutMs'] : 15000;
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
      authToken: this.authType === 'bearer' ? this.authToken : '',
      authUsername: this.authType === 'basic' ? this.authUsername : '',
      authPassword: this.authType === 'basic' ? this.authPassword : '',
      authApiKeyName: this.authType === 'apikey' ? this.authApiKeyName : 'X-API-Key',
      authApiKeyValue: this.authType === 'apikey' ? this.authApiKeyValue : '',
      authApiKeyLocation: this.authType === 'apikey' ? this.authApiKeyLocation : 'header',
      bodyType: this.bodyType,
      bodyContent: this.bodyContent,
      formEncodeMode: this.formEncodeMode,
      formFields: structuredClone(this.formFields),
      timeoutMs: this.timeoutMs,
      savedAt: Date.now(),
    };
    this.collections.update((list) => [item, ...list]);
    this.storage.set(HTTP_COLLECTIONS_KEY, this.collections(), 'workspaces');
    this.saveRequestName = '';
  }

  loadFromCollection(item: SavedRequestItem) {
    this.method = item.method;
    this.url = item.url;
    this.headers = structuredClone(item.headers ?? []);
    this.params = structuredClone(item.params ?? []);
    this.authType = item.authType ?? 'none';
    this.authToken = item.authToken ?? '';
    this.authUsername = item.authUsername ?? '';
    this.authPassword = item.authPassword ?? '';
    this.authApiKeyName = item.authApiKeyName ?? 'X-API-Key';
    this.authApiKeyValue = item.authApiKeyValue ?? '';
    this.authApiKeyLocation = item.authApiKeyLocation ?? 'header';
    this.bodyType = item.bodyType ?? 'json';
    this.bodyContent = item.bodyContent ?? '';
    this.formEncodeMode = item.formEncodeMode ?? 'urlencoded';
    this.formFields = item.formFields?.length
      ? structuredClone(item.formFields)
      : [{ key: '', value: '', enabled: true }];
    if (typeof item.timeoutMs === 'number') {
      this.timeoutMs = item.timeoutMs;
    }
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
    this.formFields = [{ key: '', value: '', enabled: true }];
  }

  minimizeRequest(): void {
    this.requestCollapsed.set(true);
    setTimeout(() => this.expandRequestBtn?.nativeElement?.focus(), 0);
  }

  expandRequest(): void {
    this.requestCollapsed.set(false);
    setTimeout(() => this.minimizeRequestBtn?.nativeElement?.focus(), 0);
  }

  getPinnedRequestTooltip(): string {
    const parts: string[] = [this.method];
    const activeParams = this.params.filter((p) => p.enabled && p.key.trim().length > 0).length;
    const activeHeaders = this.headers.filter((h) => h.enabled && h.key.trim().length > 0).length;
    if (activeParams > 0) {
      parts.push(`${activeParams} ${activeParams === 1 ? 'param' : 'params'}`);
    }
    if (activeHeaders > 0) {
      parts.push(`${activeHeaders} ${activeHeaders === 1 ? 'header' : 'headers'}`);
    }
    return `Expand Request (${parts.join(' · ')})`;
  }

  addFormField() {
    this.formFields.push({ key: '', value: '', enabled: true });
  }

  removeFormField(index: number) {
    this.formFields.splice(index, 1);
    if (this.formFields.length === 0) {
      this.formFields.push({ key: '', value: '', enabled: true });
    }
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

  cancelRequest() {
    if (!this.loading()) return;
    this.activeRequestSeq++;
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    this.endActiveRequestOp?.();
    this.endActiveRequestOp = null;
    this.loading.set(false);
    this.hasResponse.set(true);
    this.statusCode.set(null);
    this.statusText.set('Cancelled');
    this.errorKind.set('cancelled');
    this.errorMessage.set('Request was cancelled before completion.');
    this.responseBody.set('');
    this.rawResponse.set('');
    this.responseLanguage.set('plaintext');
  }

  // --- Send HTTP Request ---
  async send() {
    if (!this.url.trim()) return;

    this.activeAbortController?.abort();
    this.endActiveRequestOp?.();
    const controller = new AbortController();
    this.activeAbortController = controller;
    const endOp = this.activeOps?.begin('http-request') ?? null;
    this.endActiveRequestOp = endOp;
    const reqSeq = ++this.activeRequestSeq;

    this.loading.set(true);
    this.hasResponse.set(false);
    this.errorMessage.set('');
    this.errorKind.set('none');
    this.responseHeaders.set([]);
    this.responseTruncated.set(false);
    this.isBinaryResponse.set(false);
    this.lastBinaryBlob = null;
    this.lastBinaryFilename = '';

    const startTime = performance.now();
    let timedOut = false;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    if (this.timeoutMs > 0) {
      timeoutHandle = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, this.timeoutMs);
    }

    try {
      const finalUrl = this.getEffectiveUrl();
      let parsedFinalUrl: URL;
      try {
        parsedFinalUrl = new URL(finalUrl);
      } catch {
        throw Object.assign(new Error(`Invalid URL: "${finalUrl}". Include http:// or https://.`), {
          _kind: 'invalid-url' as const,
        });
      }

      const effectiveHeaders = this.getEffectiveHeaders();
      let requestBody: BodyInit | undefined;

      if (!['GET', 'HEAD'].includes(this.method)) {
        if (this.bodyType === 'form') {
          const enabledFields = this.formFields.filter((f) => f.enabled && f.key.trim());
          if (this.formEncodeMode === 'multipart') {
            const fd = new FormData();
            for (const f of enabledFields) {
              fd.append(this.resolveVariables(f.key.trim()), this.resolveVariables(f.value));
            }
            requestBody = fd;
            // Let the browser set multipart/form-data with its generated boundary
            for (const hKey of Object.keys(effectiveHeaders)) {
              if (hKey.toLowerCase() === 'content-type') {
                delete effectiveHeaders[hKey];
              }
            }
          } else {
            const params = new URLSearchParams();
            for (const f of enabledFields) {
              params.append(this.resolveVariables(f.key.trim()), this.resolveVariables(f.value));
            }
            requestBody = params.toString();
            const hasContentType = Object.keys(effectiveHeaders).some(
              (k) => k.toLowerCase() === 'content-type',
            );
            if (!hasContentType) {
              effectiveHeaders['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
            }
          }
        } else {
          const resolvedBody = this.resolveVariables(this.bodyContent);
          requestBody = resolvedBody || undefined;
        }
      }

      const options: RequestInit = {
        method: this.method,
        headers: effectiveHeaders,
        body: requestBody,
        signal: controller.signal,
      };

      const response = await fetch(parsedFinalUrl.toString(), options);
      if (this.destroyed || reqSeq !== this.activeRequestSeq) return;

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const resHeaders: Array<{ key: string; value: string }> = [];
      response.headers.forEach((value, key) => {
        resHeaders.push({ key, value });
      });

      const isBinary =
        /^(image|audio|video|font)\//.test(contentType) ||
        contentType.includes('application/octet-stream') ||
        contentType.includes('application/pdf') ||
        contentType.includes('application/zip');

      let text = '';
      let sizeBytes = 0;

      if (response.status === 204 || response.status === 205 || this.method === 'HEAD') {
        text = '';
        sizeBytes = 0;
      } else if (isBinary) {
        const buf = await response.arrayBuffer();
        if (this.destroyed || reqSeq !== this.activeRequestSeq) return;
        sizeBytes = buf.byteLength;
        this.lastBinaryBlob = new Blob([buf], { type: contentType || 'application/octet-stream' });
        this.lastBinaryFilename = `response-${Date.now()}`;
        this.isBinaryResponse.set(true);
        text = `[Binary response: ${contentType || 'application/octet-stream'}, ${formatBytes(sizeBytes)}]\nUse the Download button above to save this file.`;
      } else {
        text = await response.text();
        if (this.destroyed || reqSeq !== this.activeRequestSeq) return;
        sizeBytes = new Blob([text]).size;
      }

      const endTime = performance.now();
      const durationMs = Math.round(endTime - startTime);

      let formattedBody = text;
      let language: 'json' | 'xml' | 'html' | 'plaintext' = 'plaintext';

      if (!isBinary && text.length > 0) {
        if (contentType.includes('json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
          try {
            formattedBody = formatJson(text);
            language = 'json';
          } catch {
            language = 'plaintext';
          }
        } else if (
          contentType.includes('html') ||
          text.trim().startsWith('<!DOCTYPE html') ||
          text.trim().startsWith('<html')
        ) {
          language = 'html';
        } else if (contentType.includes('xml') || text.trim().startsWith('<?xml')) {
          language = 'xml';
        }
      } else if (!isBinary && (response.status === 204 || response.status === 205)) {
        formattedBody = `(${response.status} ${response.statusText || 'No Content'} — empty response body)`;
      }

      if (formattedBody.length > MAX_EDITOR_PREVIEW_CHARS) {
        this.responseTruncated.set(true);
        formattedBody =
          formattedBody.slice(0, MAX_EDITOR_PREVIEW_CHARS) +
          `\n\n... [Preview truncated at ${formatBytes(MAX_EDITOR_PREVIEW_CHARS)} for editor responsiveness. Use Copy or Download for the full ${formatBytes(sizeBytes)} payload.]`;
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

      this.addHistoryItem(this.method, this.url, response.status, durationMs);
    } catch (err: any) {
      if (this.destroyed || reqSeq !== this.activeRequestSeq) return;

      const endTime = performance.now();
      const durationMs = Math.round(endTime - startTime);

      this.hasResponse.set(true);
      this.statusCode.set(null);
      this.responseTimeMs.set(durationMs);
      this.responseSize.set('0 B');
      this.responseLanguage.set('plaintext');

      if (err?._kind === 'invalid-url') {
        this.statusText.set('Invalid URL');
        this.errorKind.set('invalid-url');
        this.errorMessage.set(err.message);
        this.responseBody.set(err.message);
      } else if (timedOut || err?.name === 'TimeoutError') {
        this.statusText.set('Request Timed Out');
        this.errorKind.set('timeout');
        const msg = `Request timed out after ${Math.round(this.timeoutMs / 1000)}s.`;
        this.errorMessage.set(msg);
        this.responseBody.set(msg);
      } else if (controller.signal.aborted || err?.name === 'AbortError') {
        this.statusText.set('Cancelled');
        this.errorKind.set('cancelled');
        this.errorMessage.set('Request was cancelled.');
        this.responseBody.set('Request was cancelled.');
      } else {
        const isMixedContent =
          typeof window !== 'undefined' &&
          window.location?.protocol === 'https:' &&
          this.getEffectiveUrl().toLowerCase().startsWith('http://');
        this.statusText.set(isMixedContent ? 'Mixed Content / Network Error' : 'CORS / Network Error');
        this.errorKind.set(isMixedContent ? 'network' : 'cors');
        const msg = isMixedContent
          ? 'Browser blocked an http:// request from an https:// page (Mixed Content), or the target host is unreachable.'
          : `${err?.message || 'Failed to fetch.'} Browsers block cross-origin responses unless the server explicitly sends Access-Control-Allow-Origin (and Access-Control-Allow-Headers / Methods for preflight).`;
        this.errorMessage.set(msg);
        this.responseBody.set(
          `Error: ${err?.message || 'Network request failed.'}\n\n` +
            `Why this happens in browser HTTP clients:\n` +
            `1. CORS: The target API did not return Access-Control-Allow-Origin for this browser origin.\n` +
            `2. Preflight failure: Custom headers or methods (PUT/PATCH/DELETE/Authorization) require OPTIONS preflight approval.\n` +
            `3. Mixed content or offline host: HTTPS pages cannot fetch plain http:// URLs (except localhost).\n\n` +
            `Workaround: Click "Copy cURL" to execute this exact request from your terminal or backend without browser CORS restrictions.`,
        );
      }

      this.addHistoryItem(this.method, this.url, 0, durationMs);
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
      endOp?.();
      if (this.endActiveRequestOp === endOp) {
        this.endActiveRequestOp = null;
      }
      if (!this.destroyed && reqSeq === this.activeRequestSeq) {
        this.loading.set(false);
      }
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
      if (this.bodyType === 'form' && this.formEncodeMode === 'multipart' && k.toLowerCase() === 'content-type') {
        continue;
      }
      parts.push(`-H '${k}: ${v}'`);
    }

    if (!['GET', 'HEAD'].includes(this.method)) {
      if (this.bodyType === 'form') {
        const enabledFields = this.formFields.filter((f) => f.enabled && f.key.trim());
        if (this.formEncodeMode === 'multipart') {
          for (const f of enabledFields) {
            parts.push(`-F '${this.resolveVariables(f.key.trim())}=${this.resolveVariables(f.value)}'`);
          }
        } else if (enabledFields.length > 0) {
          const encoded = new URLSearchParams();
          for (const f of enabledFields) {
            encoded.append(this.resolveVariables(f.key.trim()), this.resolveVariables(f.value));
          }
          parts.push(`-d '${encoded.toString()}'`);
        }
      } else {
        const resolvedBody = this.resolveVariables(this.bodyContent);
        if (resolvedBody.trim()) {
          parts.push(`-d '${resolvedBody.replace(/'/g, "'\\''")}'`);
        }
      }
    }

    const command = parts.join(' \\\n  ');
    copyWithSignal(command, this.copiedCurl);
  }

  importCurl() {
    const raw = this.curlImportInput.trim();
    this.curlImportError.set('');
    if (!raw) {
      this.curlImportError.set('Please paste a cURL command.');
      return;
    }

    try {
      const parsed = parseCurlCommand(raw);
      if (parsed.url) this.url = parsed.url;
      if (parsed.method) this.method = parsed.method.toUpperCase();

      // Restore auth & headers without duplicating Authorization header
      this.authType = 'none';
      this.authToken = '';
      this.authUsername = '';
      this.authPassword = '';
      const remainingHeaders: KeyValueItem[] = [];

      if (parsed.basicAuth) {
        this.authType = 'basic';
        this.authUsername = parsed.basicAuth.username;
        this.authPassword = parsed.basicAuth.password ?? '';
      }

      for (const h of parsed.headers) {
        if (parsed.basicAuth && h.name.toLowerCase() === 'authorization' && h.value.toLowerCase().startsWith('basic ')) {
          continue;
        }
        if (!parsed.basicAuth && h.name.toLowerCase() === 'authorization' && /^bearer\s+/i.test(h.value)) {
          this.authType = 'bearer';
          this.authToken = h.value.replace(/^bearer\s+/i, '').trim();
          continue;
        }
        remainingHeaders.push({ key: h.name, value: h.value, enabled: true });
      }
      this.headers = remainingHeaders;

      if (parsed.bodyType === 'multipart' && parsed.formData.length > 0) {
        this.bodyType = 'form';
        this.formEncodeMode = 'multipart';
        this.formFields = parsed.formData.map((f) => ({ key: f.key, value: f.value, enabled: true }));
        this.activeRequestTab = 'body';
      } else if (parsed.bodyType === 'form-urlencoded' && parsed.body) {
        this.bodyType = 'form';
        this.formEncodeMode = 'urlencoded';
        const sp = new URLSearchParams(parsed.body);
        const fields: KeyValueItem[] = [];
        sp.forEach((value, key) => fields.push({ key, value, enabled: true }));
        this.formFields = fields.length > 0 ? fields : [{ key: '', value: '', enabled: true }];
        this.activeRequestTab = 'body';
      } else if (parsed.body) {
        this.bodyType = parsed.bodyType === 'json' ? 'json' : 'text';
        this.bodyContent = parsed.body;
        this.activeRequestTab = 'body';
      }

      this.extractParamsFromUrl();
      this.showImportModal.set(false);
      this.curlImportInput = '';
      this.curlImportError.set('');
    } catch (err) {
      this.curlImportError.set((err as Error)?.message || 'Could not parse the cURL command.');
    }
  }

  // --- Copy & Download Utilities ---
  copyResponse() {
    copyWithSignal(this.rawResponse() || this.responseBody(), this.copiedResponse);
  }

  downloadResponse() {
    if (this.isBinaryResponse() && this.lastBinaryBlob) {
      downloadBlobFile(this.lastBinaryBlob, this.lastBinaryFilename || `response-${Date.now()}.bin`);
      return;
    }
    const ext = this.responseLanguage() === 'json' ? 'json' : this.responseLanguage() === 'html' ? 'html' : 'txt';
    downloadTextFile(this.rawResponse() || this.responseBody(), `response-${Date.now()}.${ext}`);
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
