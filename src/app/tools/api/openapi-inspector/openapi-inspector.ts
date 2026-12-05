import { Component, Injector, Input, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { load as loadYaml } from 'js-yaml';
import { formatJson } from '../../../core/engines/json-engine';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import {
  inspectOpenApi,
  generateCurlCommand,
  OpenApiEndpoint,
  OpenApiInspection,
  OpenApiSchemaDetail,
  SAMPLE_OPENAPI_SPEC,
} from '../../../core/engines/openapi-engine';
import {
  diffOpenApiSpecs,
  type OpenApiChangeImpact,
  type OpenApiDiffResult,
} from '../../../core/engines/openapi-diff-engine';

export interface EndpointGroup {
  name: string;
  description?: string;
  endpoints: OpenApiEndpoint[];
  methodCounts: Record<string, number>;
}

export interface MethodCountStats {
  GET: number;
  POST: number;
  PUT: number;
  PATCH: number;
  DELETE: number;
  [key: string]: number;
}

const SAMPLE_COMPARE_SPEC = JSON.stringify(
  {
    openapi: '3.0.3',
    info: {
      title: 'Petstore API',
      description: 'Updated v2 API specification for comparison.',
      version: '2.0.0',
    },
    servers: [{ url: 'https://api.petstore.io/v2', description: 'Production Server v2' }],
    tags: [
      { name: 'pets', description: 'Operations about pets' },
      { name: 'store', description: 'Store orders and inventory' },
    ],
    paths: {
      '/pets': {
        get: {
          tags: ['pets'],
          summary: 'List all pets',
          parameters: [
            { name: 'limit', in: 'query', required: false, schema: { type: 'integer', default: 20 } },
            {
              name: 'status',
              in: 'query',
              required: true,
              schema: { type: 'string', enum: ['available', 'pending'] },
            },
          ],
          responses: {
            '200': {
              description: 'List of pets',
              content: {
                'application/json': {
                  schema: { type: 'array', items: { $ref: '#/components/schemas/Pet' } },
                },
              },
            },
          },
        },
        post: {
          tags: ['pets'],
          summary: 'Create a new pet',
          security: [{ bearerAuth: [] }],
          requestBody: {
            description: 'Pet data to create',
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
          },
          responses: {
            '201': { description: 'Pet created successfully' },
          },
        },
      },
      '/pets/{petId}': {
        get: {
          tags: ['pets'],
          summary: 'Get pet by ID',
          parameters: [
            { name: 'petId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': {
              description: 'Pet details',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
            },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
      schemas: {
        Pet: {
          type: 'object',
          required: ['name', 'category', 'tag'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string' },
            category: { type: 'string' },
            tag: { type: 'string' },
            status: { type: 'string', enum: ['available', 'pending', 'adopted'] },
          },
        },
      },
    },
  },
  null,
  2,
);

@Component({
  selector: 'app-openapi-inspector',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor],
  templateUrl: './openapi-inspector.html',
  styleUrls: ['./openapi-inspector.css'],
})
export class OpenapiInspector implements OnInit, OnDestroy {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private copyTimeout: ReturnType<typeof setTimeout> | null = null;

  input = signal(SAMPLE_OPENAPI_SPEC);
  compareSpec = signal('');
  inspection = signal<OpenApiInspection | null>(null);
  error = signal('');

  detectedFormat = computed<'JSON' | 'YAML'>(() => {
    const raw = this.input().trim();
    if (!raw) return 'JSON';
    if (raw.startsWith('{') || raw.startsWith('[')) return 'JSON';
    return 'YAML';
  });

  editorLanguage = computed(() => (this.detectedFormat() === 'YAML' ? 'yaml' : 'json'));

  // UI state
  activeTab = signal<'endpoints' | 'schemas' | 'overview' | 'diff'>('endpoints');
  groupBy = signal<'tag' | 'path' | 'method' | 'flat'>('tag');
  searchQuery = signal('');
  schemaSearchQuery = signal('');
  visibleSchemaLimit = signal(40);
  selectedMethod = signal('ALL');
  selectedServerUrl = signal('');
  curlMultiline = signal(true);
  specEditorCollapsed = signal(false);

  // Integrated Diff options
  diffFilter = signal<'all' | OpenApiChangeImpact>('all');
  diffDirection = signal<'current-as-base' | 'current-as-target'>('current-as-base');

  // Server URL inline editing
  editingServer = signal(false);
  private previousServerUrl = signal('');

  // Expand / collapse states
  expandedEndpoints = signal<Set<string>>(new Set());
  collapsedGroups = signal<Set<string>>(new Set());

  // Copy feedback state
  copiedId = signal<string | null>(null);

  ngOnInit() {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'openapi-inspector');
    this.toolState.connect(
      () => this.readToolState(),
      (snapshot) => this.restoreToolState(snapshot),
      this.injector,
    );
    this.inspect();
  }

  ngOnDestroy(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (this.copyTimeout) clearTimeout(this.copyTimeout);
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        document: this.input(),
        compareSpec: this.compareSpec(),
      },
      output: { error: this.error() },
      options: {
        activeTab: this.activeTab(),
        groupBy: this.groupBy(),
        searchQuery: this.searchQuery(),
        selectedMethod: this.selectedMethod(),
        selectedServerUrl: this.selectedServerUrl(),
        curlMultiline: this.curlMultiline(),
        expandedEndpoints: [...this.expandedEndpoints()],
        collapsedGroups: [...this.collapsedGroups()],
        specEditorCollapsed: this.specEditorCollapsed(),
        diffFilter: this.diffFilter(),
        diffDirection: this.diffDirection(),
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.input.set(state.input['document'] ?? SAMPLE_OPENAPI_SPEC);
    this.compareSpec.set(state.input['compareSpec'] ?? '');
    this.error.set(state.output['error'] ?? '');
    this.activeTab.set(state.options['activeTab'] ?? 'endpoints');
    this.groupBy.set(state.options['groupBy'] ?? 'tag');
    this.searchQuery.set(state.options['searchQuery'] ?? '');
    this.selectedMethod.set(state.options['selectedMethod'] ?? 'ALL');
    this.selectedServerUrl.set(state.options['selectedServerUrl'] ?? '');
    this.curlMultiline.set(state.options['curlMultiline'] ?? true);
    this.expandedEndpoints.set(new Set(state.options['expandedEndpoints'] ?? []));
    this.collapsedGroups.set(new Set(state.options['collapsedGroups'] ?? []));
    this.specEditorCollapsed.set(state.options['specEditorCollapsed'] ?? false);
    this.diffFilter.set(state.options['diffFilter'] ?? 'all');
    this.diffDirection.set(state.options['diffDirection'] ?? 'current-as-base');
  }

  setGroupBy(mode: 'tag' | 'path' | 'method' | 'flat'): void {
    this.groupBy.set(mode);
  }

  onSpecInputChange(val: string): void {
    this.input.set(val);
  }

  inspect() {
    try {
      const src = this.input().trim();
      if (!src) {
        this.inspection.set(null);
        this.error.set('');
        return;
      }

      const res = inspectOpenApi(src, this.selectedServerUrl());
      this.inspection.set(res);
      this.error.set('');
      this.visibleSchemaLimit.set(40);

      if (!this.selectedServerUrl() && res.servers.length > 0) {
        this.selectedServerUrl.set(res.servers[0].url);
      }

      // Auto-collapse secondary groups for large specs (> 30 endpoints) so rendering stays fast
      if (res.endpoints.length > 30 && this.collapsedGroups().size === 0) {
        const groups = this.groupedEndpoints();
        if (groups.length > 1) {
          this.collapsedGroups.set(new Set(groups.slice(1).map((g) => g.name)));
        }
      }
    } catch (err) {
      this.error.set(`Invalid OpenAPI Specification: ${(err as Error).message}`);
      this.inspection.set(null);
    }
  }

  loadSample() {
    this.input.set(SAMPLE_OPENAPI_SPEC);
    this.selectedServerUrl.set('');
    this.collapsedGroups.set(new Set());
    this.inspect();
  }

  loadSampleCompare() {
    this.compareSpec.set(SAMPLE_COMPARE_SPEC);
  }

  formatJson() {
    try {
      const src = this.input().trim();
      if (!src) return;
      if (this.detectedFormat() === 'YAML') {
        const parsed = loadYaml(src);
        this.input.set(formatJson(parsed));
      } else {
        this.input.set(formatJson(src));
      }
      this.inspect();
    } catch (err) {
      this.error.set(`Cannot format invalid input: ${(err as Error).message}`);
    }
  }

  clearInput() {
    this.input.set('');
    this.inspection.set(null);
    this.error.set('');
  }

  startEditServer(inputEl?: HTMLInputElement) {
    this.previousServerUrl.set(this.selectedServerUrl());
    this.editingServer.set(true);
    if (inputEl) {
      setTimeout(() => {
        inputEl.focus();
        inputEl.select();
      }, 0);
    }
  }

  saveServerUrl(value: string) {
    const clean = value.trim();
    if (clean) {
      this.selectedServerUrl.set(clean);
      this.inspect();
    }
    this.editingServer.set(false);
  }

  cancelEditServer() {
    this.selectedServerUrl.set(this.previousServerUrl());
    this.editingServer.set(false);
  }

  // Filtered endpoints based on search and method
  filteredEndpoints = computed(() => {
    const insp = this.inspection();
    if (!insp) return [];

    const query = this.searchQuery().toLowerCase().trim();
    const method = this.selectedMethod().toUpperCase();

    return insp.endpoints.filter((ep) => {
      if (method !== 'ALL' && ep.method !== method) {
        return false;
      }

      if (query) {
        const matchesPath = ep.path.toLowerCase().includes(query);
        const matchesSummary = ep.summary.toLowerCase().includes(query);
        const matchesDesc = ep.description?.toLowerCase().includes(query) ?? false;
        const matchesTags = ep.tags.some((t) => t.toLowerCase().includes(query));
        const matchesOpId = ep.operationId?.toLowerCase().includes(query) ?? false;

        if (!matchesPath && !matchesSummary && !matchesDesc && !matchesTags && !matchesOpId) {
          return false;
        }
      }

      return true;
    });
  });

  // Filtered & paginated schemas for smooth rendering on large OpenAPI specs
  filteredSchemas = computed(() => {
    const all = this.inspection()?.schemas ?? [];
    const q = this.schemaSearchQuery().toLowerCase().trim();
    if (!q) return all;
    return all.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.description?.toLowerCase().includes(q) ?? false) ||
        s.properties.some((p) => p.name.toLowerCase().includes(q)),
    );
  });

  visibleSchemas = computed(() => {
    return this.filteredSchemas().slice(0, this.visibleSchemaLimit());
  });

  showMoreSchemas(): void {
    this.visibleSchemaLimit.update((n) => n + 40);
  }

  // Grouped endpoints based on groupBy mode
  groupedEndpoints = computed<EndpointGroup[]>(() => {
    const endpoints = this.filteredEndpoints();
    const mode = this.groupBy();
    const insp = this.inspection();

    if (endpoints.length === 0) return [];

    const groupMap = new Map<string, { description?: string; endpoints: OpenApiEndpoint[] }>();

    if (mode === 'tag') {
      const tagDescMap = new Map<string, string>();
      for (const t of insp?.tags ?? []) {
        if (t.description) tagDescMap.set(t.name, t.description);
      }

      for (const ep of endpoints) {
        const tags = ep.tags.length > 0 ? ep.tags : ['Untagged'];
        for (const tag of tags) {
          if (!groupMap.has(tag)) {
            groupMap.set(tag, { description: tagDescMap.get(tag), endpoints: [] });
          }
          groupMap.get(tag)!.endpoints.push(ep);
        }
      }
    } else if (mode === 'path') {
      for (const ep of endpoints) {
        const segments = ep.path.split('/').filter(Boolean);
        const rootSegment = segments.length > 0 ? `/${segments[0]}` : '/';
        if (!groupMap.has(rootSegment)) {
          groupMap.set(rootSegment, { endpoints: [] });
        }
        groupMap.get(rootSegment)!.endpoints.push(ep);
      }
    } else if (mode === 'method') {
      const methodOrder = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD', 'TRACE'];
      for (const m of methodOrder) {
        const matched = endpoints.filter((e) => e.method === m);
        if (matched.length > 0) {
          groupMap.set(m, { endpoints: matched });
        }
      }
    } else {
      groupMap.set('All Endpoints', { endpoints });
    }

    return Array.from(groupMap.entries()).map(([name, data]) => {
      const methodCounts: Record<string, number> = {};
      for (const ep of data.endpoints) {
        methodCounts[ep.method] = (methodCounts[ep.method] || 0) + 1;
      }
      return {
        name,
        description: data.description,
        endpoints: data.endpoints,
        methodCounts,
      };
    });
  });

  // Method stats for quick badges
  methodStats = computed<MethodCountStats>(() => {
    const endpoints = this.inspection()?.endpoints ?? [];
    const counts: MethodCountStats = { GET: 0, POST: 0, PUT: 0, PATCH: 0, DELETE: 0 };
    for (const ep of endpoints) {
      if (counts[ep.method] !== undefined) {
        counts[ep.method]++;
      } else {
        counts[ep.method] = 1;
      }
    }
    return counts;
  });

  // Integrated OpenAPI Diff computation (only computes when diff tab is active & comparison spec provided)
  diffAnalysis = computed<{ result: OpenApiDiffResult | null; error: string | null }>(() => {
    if (this.activeTab() !== 'diff') {
      return { result: null, error: null };
    }
    const baseInput = this.input().trim();
    const otherInput = this.compareSpec().trim();
    if (!baseInput || !otherInput) {
      return { result: null, error: null };
    }
    const baseSpec = this.diffDirection() === 'current-as-base' ? baseInput : otherInput;
    const targetSpec = this.diffDirection() === 'current-as-base' ? otherInput : baseInput;
    try {
      const result = diffOpenApiSpecs(baseSpec, targetSpec);
      return { result, error: null };
    } catch (err) {
      return { result: null, error: (err as Error).message };
    }
  });

  filteredDiffChanges = computed(() => {
    const res = this.diffAnalysis().result;
    if (!res) return [];
    const filter = this.diffFilter();
    return filter === 'all' ? res.changes : res.changes.filter((c) => c.impact === filter);
  });

  toggleDiffDirection(): void {
    this.diffDirection.update((d) =>
      d === 'current-as-base' ? 'current-as-target' : 'current-as-base',
    );
  }

  async copyDiffSummary(): Promise<void> {
    const res = this.diffAnalysis().result;
    if (!res) return;
    const lines = [
      `# OpenAPI Diff: ${res.baseTitle} v${res.baseVersion} -> ${res.targetTitle} v${res.targetVersion}`,
      `Breaking: ${res.breakingCount} | Non-breaking: ${res.nonBreakingCount} | Info: ${res.infoCount}`,
      '',
      ...res.changes.map(
        (c) =>
          `- [${c.impact.toUpperCase()}] (${c.category} ${c.kind}) ${c.target}: ${c.summary}${
            c.details.length ? '\n  - ' + c.details.join('\n  - ') : ''
          }`,
      ),
    ];
    await this.copyText(lines.join('\n'), 'diff-summary');
  }

  toggleEndpoint(id: string) {
    const current = new Set(this.expandedEndpoints());
    if (current.has(id)) {
      current.delete(id);
    } else {
      current.add(id);
    }
    this.expandedEndpoints.set(current);
  }

  isEndpointExpanded(id: string): boolean {
    return this.expandedEndpoints().has(id);
  }

  toggleGroup(groupName: string) {
    const current = new Set(this.collapsedGroups());
    if (current.has(groupName)) {
      current.delete(groupName);
    } else {
      current.add(groupName);
    }
    this.collapsedGroups.set(current);
  }

  isGroupCollapsed(groupName: string): boolean {
    return this.collapsedGroups().has(groupName);
  }

  expandAll() {
    const allEpIds = new Set<string>();
    for (const ep of this.filteredEndpoints()) {
      allEpIds.add(ep.id);
    }
    this.expandedEndpoints.set(allEpIds);
    this.collapsedGroups.set(new Set());
  }

  collapseAll() {
    this.expandedEndpoints.set(new Set());
    const allGroups = new Set<string>();
    for (const g of this.groupedEndpoints()) {
      allGroups.add(g.name);
    }
    this.collapsedGroups.set(allGroups);
  }

  // cURL Generation for specific endpoint with active settings
  getCurl(endpoint: OpenApiEndpoint): string {
    const server =
      this.selectedServerUrl() || this.inspection()?.servers[0]?.url || 'https://api.example.com';
    return generateCurlCommand(endpoint, server, { multiline: this.curlMultiline() });
  }

  async copyCurl(endpoint: OpenApiEndpoint, event?: MouseEvent) {
    if (event) event.stopPropagation();
    const curl = this.getCurl(endpoint);
    await this.copyText(curl, `curl-${endpoint.id}`);
  }

  async copyPath(endpoint: OpenApiEndpoint, event?: MouseEvent) {
    if (event) event.stopPropagation();
    await this.copyText(endpoint.path, `path-${endpoint.id}`);
  }

  async copySchemaJson(schema: OpenApiSchemaDetail, event?: MouseEvent) {
    if (event) event.stopPropagation();
    await this.copyText(schema.sampleJson, `schema-${schema.name}`);
  }

  async copyAllCurls() {
    const endpoints = this.filteredEndpoints();
    const server =
      this.selectedServerUrl() || this.inspection()?.servers[0]?.url || 'https://api.example.com';
    const allCurls = endpoints
      .map(
        (ep) =>
          `# ${ep.method} ${ep.path}\n${generateCurlCommand(ep, server, { multiline: false })}\n`,
      )
      .join('\n');
    await this.copyText(allCurls, 'all-curls');
  }

  private async copyText(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.setCopiedFeedback(id);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      this.setCopiedFeedback(id);
    }
  }

  private setCopiedFeedback(id: string) {
    this.copiedId.set(id);
    if (this.copyTimeout) clearTimeout(this.copyTimeout);
    this.copyTimeout = setTimeout(() => {
      this.copiedId.set(null);
    }, 2200);
  }

  isCopied(id: string): boolean {
    return this.copiedId() === id;
  }

  getMethodClass(method: string): string {
    switch (method.toUpperCase()) {
      case 'GET':
        return 'method-get';
      case 'POST':
        return 'method-post';
      case 'PUT':
        return 'method-put';
      case 'PATCH':
        return 'method-patch';
      case 'DELETE':
        return 'method-delete';
      case 'OPTIONS':
        return 'method-options';
      case 'HEAD':
        return 'method-head';
      default:
        return 'method-default';
    }
  }
}
