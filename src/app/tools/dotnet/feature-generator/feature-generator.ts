import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  GeneratedFilesExplorer,
  buildFileTreeRows,
  type FileTreeRow,
} from '../../../shared/generated-files-explorer/generated-files-explorer';
import { copyWithSignal } from '../../../shared/browser-utils';
import {
  generateFeatureFiles,
  formatFeatureBundle,
  type ArchitectureStyle,
  FeatureGeneratorValidationError,
  type FeatureGeneratorOptions,
  type FeatureProperty,
  type GeneratedFile,
} from '../../../core/engines/feature-generator-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState } from '../../../core/tool/tool-state';

export interface FolderGroup {
  folder: string;
  files: GeneratedFile[];
}

export type { FileTreeRow };

@Component({
  selector: 'app-feature-generator',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    GeneratedFilesExplorer,
  ],
  templateUrl: './feature-generator.html',
  styleUrls: ['./feature-generator.css'],
})
export class FeatureGenerator implements OnInit {
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);

  @Input({ required: true }) instanceId!: string;
  readonly feature = signal('Product');
  readonly namespace = signal('MyApp');
  readonly properties = signal<FeatureProperty[]>([
    { name: 'Name', type: 'string', required: true, maxLength: 200 },
    { name: 'Price', type: 'decimal', required: true },
  ]);

  readonly selectedFilePath = signal<string>('');
  readonly collapsedFolders = signal<Set<string>>(new Set());
  readonly showConfigDrawer = signal(false);
  readonly copiedAll = signal(false);

  private readonly toolState = signal<ToolState | null>(null);
  private readonly sidebarOptions = computed<Record<string, unknown>>(
    () => this.toolState()?.state().options ?? {},
  );

  // Sidebar options are owned by OptionsPanel via ToolState so changes reactively regenerate files.
  readonly architectureStyle = computed<ArchitectureStyle>(
    () => (this.sidebarOptions()['architectureStyle'] as ArchitectureStyle) ?? 'clean',
  );
  readonly includeEntity = computed<boolean>(
    () => (this.sidebarOptions()['includeEntity'] as boolean | undefined) ?? true,
  );
  readonly includeDto = computed<boolean>(
    () => (this.sidebarOptions()['includeDto'] as boolean | undefined) ?? true,
  );
  readonly includeRequestResponse = computed<boolean>(
    () => (this.sidebarOptions()['includeRequestResponse'] as boolean | undefined) ?? true,
  );
  readonly includeServiceInterface = computed<boolean>(
    () => (this.sidebarOptions()['includeServiceInterface'] as boolean | undefined) ?? true,
  );
  readonly includeService = computed<boolean>(
    () => (this.sidebarOptions()['includeService'] as boolean | undefined) ?? true,
  );
  readonly includeRepositoryInterface = computed<boolean>(
    () => (this.sidebarOptions()['includeRepositoryInterface'] as boolean | undefined) ?? true,
  );
  readonly includeRepository = computed<boolean>(
    () => (this.sidebarOptions()['includeRepository'] as boolean | undefined) ?? true,
  );
  readonly includeController = computed<boolean>(
    () => (this.sidebarOptions()['includeController'] as boolean | undefined) ?? true,
  );
  readonly includeValidator = computed<boolean>(
    () => (this.sidebarOptions()['includeValidator'] as boolean | undefined) ?? true,
  );
  readonly includeMapping = computed<boolean>(
    () => (this.sidebarOptions()['includeMapping'] as boolean | undefined) ?? true,
  );
  readonly includeConfiguration = computed<boolean>(
    () => (this.sidebarOptions()['includeConfiguration'] as boolean | undefined) ?? true,
  );
  readonly includeTests = computed<boolean>(
    () => (this.sidebarOptions()['includeTests'] as boolean | undefined) ?? true,
  );
  readonly includeFrontend = computed<boolean>(
    () => (this.sidebarOptions()['includeFrontend'] as boolean | undefined) ?? false,
  );
  readonly frontendFramework = computed<'angular' | 'react' | 'vue'>(
    () => (this.sidebarOptions()['frontendFramework'] as 'angular' | 'react' | 'vue') ?? 'angular',
  );

  readonly architectureOptions: { id: ArchitectureStyle; label: string }[] = [
    { id: 'clean', label: 'Clean Architecture' },
    { id: 'vertical-slice', label: 'Vertical Slice' },
    { id: 'n-tier', label: 'N-Tier / Layered' },
    { id: 'minimal-api', label: 'Minimal APIs' },
  ];

  readonly csharpTypes = ['string', 'int', 'long', 'decimal', 'double', 'bool', 'Guid', 'DateTime'];

  readonly options = computed<FeatureGeneratorOptions>(() => ({
    architectureStyle: this.architectureStyle(),
    properties: this.properties(),
    includeEntity: this.includeEntity(),
    includeDto: this.includeDto(),
    includeRequestResponse: this.includeRequestResponse(),
    includeServiceInterface: this.includeServiceInterface(),
    includeService: this.includeService(),
    includeRepositoryInterface: this.includeRepositoryInterface(),
    includeRepository: this.includeRepository(),
    includeController: this.includeController(),
    includeValidator: this.includeValidator(),
    includeMapping: this.includeMapping(),
    includeConfiguration: this.includeConfiguration(),
    includeTests: this.includeTests(),
    includeFrontend: this.includeFrontend(),
    frontendFramework: this.frontendFramework(),
  }));

  readonly generation = computed(() => {
    try {
      return {
        files: generateFeatureFiles(this.feature(), this.namespace(), this.options()),
        error: '',
      };
    } catch (error) {
      if (error instanceof FeatureGeneratorValidationError) {
        return { files: [] as GeneratedFile[], error: error.message };
      }
      throw error;
    }
  });
  readonly files = computed<GeneratedFile[]>(() => this.generation().files);
  readonly generationError = computed(() => this.generation().error);

  readonly folderGroups = computed<FolderGroup[]>(() => {
    const map = new Map<string, GeneratedFile[]>();
    for (const file of this.files()) {
      const folder = file.folder || 'Root';
      const list = map.get(folder) ?? [];
      list.push(file);
      map.set(folder, list);
    }
    return Array.from(map.entries()).map(([folder, files]) => ({ folder, files }));
  });

  readonly treeRows = computed<FileTreeRow[]>(() =>
    buildFileTreeRows(this.files(), this.collapsedFolders()),
  );

  readonly activeFile = computed<GeneratedFile | null>(() => {
    const all = this.files();
    if (all.length === 0) return null;
    const selected = this.selectedFilePath();
    return all.find((f) => (f.path || f.fileName) === selected) ?? all[0];
  });

  readonly result = computed(
    () => this.generationError() || formatFeatureBundle(this.files()),
  );

  ngOnInit(): void {
    const toolState = new ToolState(this.instanceService, this.instanceId, 'feature-generator');
    this.toolState.set(toolState);
    toolState.connect(
      () => ({
        input: {
          feature: this.feature(),
          namespace: this.namespace(),
          properties: this.properties(),
        },
        output: { document: '' },
        options: {
          selectedFilePath: this.selectedFilePath(),
        },
      }),
      (state) => {
        this.feature.set(state.input['feature'] ?? 'Product');
        this.namespace.set(state.input['namespace'] ?? 'MyApp');
        if (Array.isArray(state.input['properties'])) {
          this.properties.set(state.input['properties']);
        }
        this.selectedFilePath.set(state.options['selectedFilePath'] ?? '');
      },
      this.injector,
    );
  }

  selectFile(file: GeneratedFile): void {
    this.selectedFilePath.set(file.path || file.fileName);
  }

  toggleFolder(folderPath: string): void {
    this.collapsedFolders.update((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  }

  collapseAllFolders(): void {
    const allDirs = this.treeRows()
      .filter((r) => r.type === 'folder')
      .map((r) => r.path);
    this.collapsedFolders.set(new Set(allDirs));
  }

  expandAllFolders(): void {
    this.collapsedFolders.set(new Set());
  }

  addProperty(): void {
    this.properties.update((list) => [
      ...list,
      { name: 'Description', type: 'string', required: false, maxLength: 500 },
    ]);
  }

  removeProperty(index: number): void {
    this.properties.update((list) => list.filter((_, i) => i !== index));
  }

  updateProperty(index: number, patch: Partial<FeatureProperty>): void {
    this.properties.update((list) =>
      list.map((prop, i) => (i === index ? { ...prop, ...patch } : prop)),
    );
  }

  copyResult(): void {
    copyWithSignal(this.result(), this.copiedAll, 1500);
  }
}
