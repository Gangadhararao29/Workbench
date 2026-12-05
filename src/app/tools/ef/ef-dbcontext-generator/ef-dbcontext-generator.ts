import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { copyWithSignal } from '../../../shared/browser-utils';
import {
  generateDbContext,
  type DbContextInputMode,
  type DbContextProvider,
} from '../../../core/engines/ef-dbcontext-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

@Component({
  selector: 'app-ef-dbcontext-generator',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, CodeEditor, BrowserLimitationBanner],
  templateUrl: './ef-dbcontext-generator.html',
  styleUrls: ['./ef-dbcontext-generator.css'],
})
export class EfDbcontextGenerator implements OnInit {
  @Input({ required: true }) instanceId!: string;

  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  source = signal('');
  inputMode = signal<DbContextInputMode>('csharp');
  contextName = signal('AppDbContext');
  namespace = signal('MyApp.Infrastructure.Persistence');
  provider = signal<DbContextProvider>('sqlserver');
  applyFromAssembly = signal(true);
  includeAuditing = signal(true);
  includeSoftDelete = signal(false);
  activeOutputTab = signal<'dbcontext' | 'di'>('dbcontext');
  copied = signal(false);

  result = computed(() =>
    generateDbContext(this.source(), {
      contextName: this.contextName(),
      namespace: this.namespace(),
      provider: this.provider(),
      inputMode: this.inputMode(),
      applyConfigurationsFromAssembly: this.applyFromAssembly(),
      includeAuditingInterceptor: this.includeAuditing(),
      includeSoftDeleteFilter: this.includeSoftDelete(),
    }),
  );

  outputCode = computed(() =>
    this.activeOutputTab() === 'di'
      ? this.result().diRegistrationCode
      : this.result().dbContextCode,
  );

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'ef-dbcontext-generator');
    this.toolState.connect(
      () => this.readState(),
      (s) => this.restoreState(s),
      this.injector,
    );
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { source: this.source() },
      output: {},
      options: {
        inputMode: this.inputMode(),
        contextName: this.contextName(),
        namespace: this.namespace(),
        provider: this.provider(),
        applyFromAssembly: this.applyFromAssembly(),
        includeAuditing: this.includeAuditing(),
        includeSoftDelete: this.includeSoftDelete(),
        activeOutputTab: this.activeOutputTab(),
      },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.source.set(s.input['source'] ?? '');
    this.inputMode.set((s.options['inputMode'] as DbContextInputMode) ?? 'csharp');
    this.contextName.set(s.options['contextName'] ?? 'AppDbContext');
    this.namespace.set(s.options['namespace'] ?? 'MyApp.Infrastructure.Persistence');
    this.provider.set((s.options['provider'] as DbContextProvider) ?? 'sqlserver');
    this.applyFromAssembly.set(s.options['applyFromAssembly'] ?? true);
    this.includeAuditing.set(s.options['includeAuditing'] ?? true);
    this.includeSoftDelete.set(s.options['includeSoftDelete'] ?? false);
    this.activeOutputTab.set(s.options['activeOutputTab'] ?? 'dbcontext');
  }

  copyCode(): void {
    copyWithSignal(this.outputCode(), this.copied, 1500);
  }
}

