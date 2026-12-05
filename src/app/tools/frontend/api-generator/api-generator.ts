import { Component, Injector, Input, signal, computed, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import {
  generateApiClient,
  FRAMEWORK_OPTIONS,
  ApiGeneratorConfig,
  BaseUrlStrategy,
  SupportedFramework,
  AnyPattern,
  GenerationMode,
  GenerationResult,
} from '../../../core/engines/api-client-generator-engine';

type OutputTab = 'client' | 'dtos' | 'tests' | 'usage';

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
  ],
  templateUrl: './api-generator.html',
  styleUrls: ['./api-generator.css'],
})
export class ApiGenerator implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private toolState: ToolState | null = null;

  frameworks = FRAMEWORK_OPTIONS;

  // Framework & Mode
  framework = signal<SupportedFramework>('angular');
  pattern = signal<AnyPattern>('full-service');
  mode = signal<GenerationMode>('crud');

  // Resource, Endpoint, Method
  resourceName = signal('Product');
  endpoint = signal('/api/products');
  method = signal<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>('GET');
  baseUrlStrategy = signal<BaseUrlStrategy>('relative');
  sampleJson = signal('');
  showSampleJson = signal(false);

  // Streamlined Options
  includeErrorHandling = signal(true);
  includeCancellation = signal(true);
  includeAuth = signal(true);
  includePagination = signal(true);
  includeTsDoc = signal(true);

  // Active Output Tab
  activeTab = signal<OutputTab>('client');

  readonly outputTabs: { id: OutputTab; label: string; icon: string }[] = [
    { id: 'client', label: 'Client Code', icon: 'code' },
    { id: 'dtos', label: 'TypeScript DTOs', icon: 'data_object' },
    { id: 'tests', label: 'Unit Test Spec', icon: 'fact_check' },
    { id: 'usage', label: 'Component Usage', icon: 'preview' },
  ];

  // Copy feedback state
  copied = signal(false);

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
      baseUrlStrategy: this.baseUrlStrategy(),
      sampleJson: this.sampleJson(),
      includeErrorHandling: this.includeErrorHandling(),
      includeCancellation: this.includeCancellation(),
      includeAuth: this.includeAuth(),
      includeTsDoc: this.includeTsDoc(),
      includePagination: this.includePagination(),
    };

    return generateApiClient(config);
  });

  // Editor content for active tab
  activeCode = computed(() => {
    const res = this.generation();
    switch (this.activeTab()) {
      case 'dtos':
        return res.dtosCode;
      case 'tests':
        return res.testCode;
      case 'usage':
        return res.usageCode;
      case 'client':
      default:
        return res.clientCode;
    }
  });

  // Language for Monaco editor
  editorLanguage = computed(() => {
    if (this.activeTab() === 'usage' && this.framework() === 'vue') {
      return 'html';
    }
    return 'typescript';
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'api-generator');
    this.toolState.connect(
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
        baseUrlStrategy: this.baseUrlStrategy(),
        includeErrorHandling: this.includeErrorHandling(),
        includeCancellation: this.includeCancellation(),
        includeAuth: this.includeAuth(),
        includePagination: this.includePagination(),
        includeTsDoc: this.includeTsDoc(),
        activeTab: this.activeTab(),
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
    this.baseUrlStrategy.set((state.options['baseUrlStrategy'] as BaseUrlStrategy) ?? 'relative');
    this.includeErrorHandling.set(state.options['includeErrorHandling']);
    this.includeCancellation.set(state.options['includeCancellation']);
    this.includeAuth.set(state.options['includeAuth']);
    this.includePagination.set(state.options['includePagination']);
    this.includeTsDoc.set(state.options['includeTsDoc']);
    this.activeTab.set(state.options['activeTab']);
  }

  onFrameworkChange(newFramework: SupportedFramework): void {
    this.framework.set(newFramework);
    const patterns = this.availablePatterns();
    if (patterns.length > 0) {
      this.pattern.set(patterns[0].id);
    }
  }

  setMode(newMode: GenerationMode): void {
    this.mode.set(newMode);
    if (newMode === 'single' && !this.method()) {
      this.method.set('GET');
    }
  }

  copyCode(): void {
    copyWithSignal(this.activeCode(), this.copied);
  }
}
