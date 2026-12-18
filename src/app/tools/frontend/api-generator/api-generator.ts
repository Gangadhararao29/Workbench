import { Component, Injector, Input, signal, computed, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import {
  GeneratedFilesExplorer,
  formatFilesBundle,
} from '../../../shared/generated-files-explorer/generated-files-explorer';
import { copyWithSignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import {
  generateApiClient,
  extractOpenApiOperations,
  FRAMEWORK_OPTIONS,
  ApiGeneratorConfig,
  ApiGeneratedFile,
  OpenApiOperationSummary,
  SupportedFramework,
  AnyPattern,
  GenerationMode,
  GenerationResult,
} from '../../../core/engines/api-client-generator-engine';

@Component({
  selector: 'app-api-generator',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatTooltipModule,
    CodeEditor,
    GeneratedFilesExplorer,
  ],
  templateUrl: './api-generator.html',
  styleUrls: ['./api-generator.css'],
})
export class ApiGenerator implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly toolState = signal<ToolState | null>(null);

  frameworks = FRAMEWORK_OPTIONS;

  // Framework & Mode
  framework = signal<SupportedFramework>('angular');
  pattern = signal<AnyPattern>('full-service');
  mode = signal<GenerationMode>('crud');

  // Resource, Endpoint, Method
  resourceName = signal('Product');
  endpoint = signal('/api/products');
  method = signal<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>('GET');
  sampleJson = signal('');
  showSampleJson = signal(false);
  openApiSpec = signal('');
  showOpenApiImport = signal(false);
  selectedOpenApiOpId = signal('');
  openApiParseResult = computed(() => extractOpenApiOperations(this.openApiSpec()));

  // Options (managed from the right Options sidebar via ToolState)
  readonly includeErrorHandling = computed<boolean>(
    () => this.toolState()?.state().options['includeErrorHandling'] ?? true,
  );
  readonly includeCancellation = computed<boolean>(
    () => this.toolState()?.state().options['includeCancellation'] ?? true,
  );
  readonly includeAuth = computed<boolean>(
    () => this.toolState()?.state().options['includeAuth'] ?? true,
  );
  readonly includePagination = computed<boolean>(
    () => this.toolState()?.state().options['includePagination'] ?? true,
  );
  readonly includeTsDoc = computed<boolean>(
    () => this.toolState()?.state().options['includeTsDoc'] ?? true,
  );

  // IDE Explorer State
  selectedFilePath = signal('');
  collapsedFolders = signal<Set<string>>(new Set());

  // Copy feedback state
  copiedAll = signal(false);

  constructor(private instanceService: InstanceService, private injector: Injector) {}

  // Available patterns for selected framework
  availablePatterns = computed(() => {
    const f = this.frameworks.find((fw) => fw.id === this.framework());
    return f ? f.patterns : [];
  });

  // Current generation result
  generation = computed<GenerationResult>(() => {
    const config: ApiGeneratorConfig = {
      framework: this.framework(),
      pattern: this.pattern(),
      mode: this.mode(),
      method: this.method(),
      endpoint: this.endpoint(),
      resourceName: this.resourceName(),
      sampleJson: this.sampleJson(),
      includeErrorHandling: this.includeErrorHandling(),
      includeCancellation: this.includeCancellation(),
      includeAuth: this.includeAuth(),
      includeTsDoc: this.includeTsDoc(),
      includePagination: this.includePagination(),
    };

    return generateApiClient(config);
  });

  files = computed<ApiGeneratedFile[]>(() => this.generation().files);

  activeFile = computed<ApiGeneratedFile | null>(() => {
    const all = this.files();
    if (all.length === 0) return null;
    const selected = this.selectedFilePath();
    return all.find((f) => f.path === selected) ?? all[0];
  });

  activeCode = computed(() => this.activeFile()?.content ?? '');

  bundleCode = computed(() => formatFilesBundle(this.files()));

  ngOnInit(): void {
    const toolState = new ToolState(this.instanceService, this.instanceId, 'api-generator');
    this.toolState.set(toolState);
    toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        resourceName: this.resourceName(),
        endpoint: this.endpoint(),
        method: this.method(),
        sampleJson: this.sampleJson(),
      },
      output: {},
      options: {
        framework: this.framework(),
        pattern: this.pattern(),
        mode: this.mode(),
        selectedFilePath: this.selectedFilePath(),
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.framework.set(state.options['framework']);
    this.pattern.set(state.options['pattern']);
    this.mode.set(state.options['mode']);
    this.resourceName.set(state.input['resourceName']);
    this.endpoint.set(state.input['endpoint']);
    this.method.set(state.input['method']);
    this.sampleJson.set(state.input['sampleJson'] ?? '');

    const savedPath = state.options['selectedFilePath'] as string | undefined;
    if (savedPath) {
      this.selectedFilePath.set(savedPath);
    } else {
      // Support legacy saved instances that used activeTab instead of selectedFilePath
      const legacyTab = state.options['activeTab'] as string | undefined;
      const all = this.files();
      if (legacyTab === 'dtos') {
        const match = all.find((f) => f.folder === 'models' || f.folder === 'types');
        this.selectedFilePath.set(match?.path ?? '');
      } else if (legacyTab === 'usage') {
        const match = all.find((f) => f.folder === 'components' || f.folder === 'examples');
        this.selectedFilePath.set(match?.path ?? '');
      } else if (legacyTab === 'tests') {
        const match = all.find(
          (f) => f.fileName.includes('.spec.') || f.fileName.includes('.test.'),
        );
        this.selectedFilePath.set(match?.path ?? '');
      } else {
        this.selectedFilePath.set('');
      }
    }
  }

  onFrameworkChange(newFramework: SupportedFramework): void {
    this.framework.set(newFramework);
    const patterns = this.availablePatterns();
    if (patterns.length > 0) {
      this.pattern.set(patterns[0].id);
    }
    this.selectedFilePath.set('');
  }

  setMode(newMode: GenerationMode): void {
    this.mode.set(newMode);
    if (newMode === 'single' && !this.method()) {
      this.method.set('GET');
    }
  }

  selectFile(file: ApiGeneratedFile): void {
    this.selectedFilePath.set(file.path);
  }

  applyOpenApiOperation(opId: string): void {
    this.selectedOpenApiOpId.set(opId);
    const op: OpenApiOperationSummary | undefined = this.openApiParseResult().operations.find(
      (item) => item.id === opId,
    );
    if (!op) return;
    this.resourceName.set(op.resourceName);
    this.endpoint.set(op.path);
    this.method.set(op.method);
    this.mode.set('single');
    if (op.sampleJson) {
      this.sampleJson.set(op.sampleJson);
      this.showSampleJson.set(true);
    }
  }

  copyBundle(): void {
    copyWithSignal(this.bundleCode(), this.copiedAll, 1500);
  }
}
