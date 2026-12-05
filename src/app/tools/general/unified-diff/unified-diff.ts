import {
  Component,
  ElementRef,
  Injector,
  Input,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { DiffEditor } from '../../../shared/diff-editor/diff-editor';
import { copyWithSignal, downloadTextFile } from '../../../shared/browser-utils';
import { diffJson, sortAndFormatJson } from '../../../core/engines/json-diff-engine';
import {
  diffOpenApiSpecs,
  type OpenApiChangeImpact,
  type OpenApiDiffResult,
} from '../../../core/engines/openapi-diff-engine';
import {
  diffSqlSchemas,
  type MigrationDialect,
  type SqlSchemaDiffResult,
} from '../../../core/engines/sql-schema-diff-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

export type UnifiedDiffMode = 'code' | 'json' | 'openapi' | 'sql';

const CODE_LANGUAGES = [
  { id: 'typescript', label: 'TypeScript' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'csharp', label: 'C#' },
  { id: 'sql', label: 'SQL' },
  { id: 'json', label: 'JSON' },
  { id: 'xml', label: 'XML' },
  { id: 'yaml', label: 'YAML' },
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'plaintext', label: 'Plain Text' },
];

const DEFAULT_INPUTS_HEIGHT = 190;
const MIN_INPUTS_HEIGHT = 110;
const MIN_RESULT_HEIGHT = 180;
const RESIZER_ALLOWANCE = 22;

@Component({
  selector: 'app-unified-diff',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    CodeEditor,
    DiffEditor,
  ],
  templateUrl: './unified-diff.html',
  styleUrls: ['./unified-diff.css'],
})
export class UnifiedDiff implements OnInit {
  @Input({ required: true }) instanceId!: string;
  @ViewChild('diffWorkspace') private diffWorkspace?: ElementRef<HTMLElement>;
  @ViewChild('inputsGrid') private inputsGrid?: ElementRef<HTMLElement>;

  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private toolState: ToolState | null = null;

  readonly modes: { id: UnifiedDiffMode; label: string; icon: string }[] = [
    { id: 'code', label: 'Code / Text', icon: 'code' },
    { id: 'json', label: 'JSON', icon: 'data_object' },
    { id: 'openapi', label: 'OpenAPI', icon: 'api' },
    { id: 'sql', label: 'SQL Schema', icon: 'storage' },
  ];

  readonly languages = CODE_LANGUAGES;
  readonly dialects: { id: MigrationDialect; label: string }[] = [
    { id: 'tsql', label: 'SQL Server (T-SQL)' },
    { id: 'postgres', label: 'PostgreSQL' },
    { id: 'mysql', label: 'MySQL' },
    { id: 'sqlite', label: 'SQLite' },
  ];

  activeMode = signal<UnifiedDiffMode>('code');
  inputsHeight = signal<number | null>(null);
  isResizing = signal(false);
  renderSideBySide = signal(true);
  ignoreTrimWhitespace = signal(false);
  private resizeStartY = 0;
  private resizeStartHeight = 0;

  // Code mode
  codeLanguage = signal('typescript');
  codeOriginal = signal('');
  codeModified = signal('');

  codeIsIdentical = computed(() => {
    const a = this.codeOriginal();
    const b = this.codeModified();
    if (!this.ignoreTrimWhitespace()) return a === b;
    const normalize = (s: string) =>
      s
        .split(/\r?\n/)
        .map((line) => line.trim())
        .join('\n');
    return normalize(a) === normalize(b);
  });

  isLargeInput = computed(() => {
    const mode = this.activeMode();
    if (mode === 'code') return this.codeOriginal().length + this.codeModified().length > 250_000;
    if (mode === 'json') return this.jsonLeft().length + this.jsonRight().length > 250_000;
    if (mode === 'openapi') return this.openApiBase().length + this.openApiTarget().length > 250_000;
    return this.sqlSourceDdl().length + this.sqlTargetDdl().length > 250_000;
  });

  // JSON mode
  jsonLeft = signal('');
  jsonRight = signal('');
  jsonViewMode = signal<'visual' | 'semantic'>('visual');

  // OpenAPI mode
  openApiBase = signal('');
  openApiTarget = signal('');
  openApiFilter = signal<'all' | OpenApiChangeImpact>('all');
  openApiView = signal<'changes' | 'spec-diff'>('changes');

  // SQL Schema mode
  sqlSourceDdl = signal('');
  sqlTargetDdl = signal('');
  sqlDialect = signal<MigrationDialect>('tsql');
  sqlIncludeDrops = signal(false);
  sqlWrapTx = signal(true);
  sqlView = signal<'summary' | 'script'>('summary');
  copiedMigration = signal(false);

  jsonDiffAnalysis = computed(() => {
    try {
      const res = diffJson(this.jsonLeft(), this.jsonRight());
      return { ...res, error: null as string | null };
    } catch (e) {
      return {
        changes: [],
        summary: '',
        formattedDelta: '',
        changeCount: null as number | null,
        error: `Invalid JSON: ${(e as Error).message}`,
      };
    }
  });

  openApiDiffAnalysis = computed<{ result: OpenApiDiffResult | null; error: string | null }>(() => {
    try {
      const result = diffOpenApiSpecs(this.openApiBase(), this.openApiTarget());
      return { result, error: null };
    } catch (e) {
      return { result: null, error: (e as Error).message };
    }
  });

  filteredOpenApiChanges = computed(() => {
    const res = this.openApiDiffAnalysis().result;
    if (!res) return [];
    const filter = this.openApiFilter();
    return filter === 'all' ? res.changes : res.changes.filter((c) => c.impact === filter);
  });

  sqlDiffResult = computed<SqlSchemaDiffResult>(() =>
    diffSqlSchemas(this.sqlSourceDdl(), this.sqlTargetDdl(), {
      dialect: this.sqlDialect(),
      includeDrops: this.sqlIncludeDrops(),
      wrapInTransaction: this.sqlWrapTx(),
    }),
  );

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'diff');
    this.toolState.connect(
      () => this.readState(),
      (snapshot) => this.restoreState(snapshot),
      this.injector,
    );

    const queryMode = this.route?.snapshot?.queryParamMap?.get('mode');
    if (queryMode && ['code', 'json', 'openapi', 'sql'].includes(queryMode)) {
      this.activeMode.set(queryMode as UnifiedDiffMode);
    }
  }

  private readState(): ToolStateSnapshot {
    return {
      input: {
        codeOriginal: this.codeOriginal(),
        codeModified: this.codeModified(),
        jsonLeft: this.jsonLeft(),
        jsonRight: this.jsonRight(),
        openApiBase: this.openApiBase(),
        openApiTarget: this.openApiTarget(),
        sqlSourceDdl: this.sqlSourceDdl(),
        sqlTargetDdl: this.sqlTargetDdl(),
      },
      output: {},
      options: {
        mode: this.activeMode(),
        renderSideBySide: this.renderSideBySide(),
        ignoreTrimWhitespace: this.ignoreTrimWhitespace(),
        codeLanguage: this.codeLanguage(),
        jsonViewMode: this.jsonViewMode(),
        openApiFilter: this.openApiFilter(),
        openApiView: this.openApiView(),
        sqlDialect: this.sqlDialect(),
        sqlIncludeDrops: this.sqlIncludeDrops(),
        sqlWrapTx: this.sqlWrapTx(),
        sqlView: this.sqlView(),
      },
    };
  }

  private restoreState(state: ToolStateSnapshot): void {
    this.codeOriginal.set(state.input['codeOriginal'] ?? '');
    this.codeModified.set(state.input['codeModified'] ?? '');
    this.jsonLeft.set(state.input['jsonLeft'] ?? '');
    this.jsonRight.set(state.input['jsonRight'] ?? '');
    this.openApiBase.set(state.input['openApiBase'] ?? '');
    this.openApiTarget.set(state.input['openApiTarget'] ?? '');
    this.sqlSourceDdl.set(state.input['sqlSourceDdl'] ?? '');
    this.sqlTargetDdl.set(state.input['sqlTargetDdl'] ?? '');

    this.activeMode.set((state.options['mode'] as UnifiedDiffMode) ?? 'code');
    this.renderSideBySide.set(state.options['renderSideBySide'] ?? true);
    this.ignoreTrimWhitespace.set(state.options['ignoreTrimWhitespace'] ?? false);
    this.codeLanguage.set(state.options['codeLanguage'] ?? 'typescript');
    this.jsonViewMode.set(state.options['jsonViewMode'] ?? 'visual');
    this.openApiFilter.set(state.options['openApiFilter'] ?? 'all');
    this.openApiView.set(state.options['openApiView'] ?? 'changes');
    this.sqlDialect.set(state.options['sqlDialect'] ?? 'tsql');
    this.sqlIncludeDrops.set(state.options['sqlIncludeDrops'] ?? false);
    this.sqlWrapTx.set(state.options['sqlWrapTx'] ?? true);
    this.sqlView.set(state.options['sqlView'] ?? 'summary');
  }

  setMode(mode: UnifiedDiffMode): void {
    this.activeMode.set(mode);
  }

  onSplitResizeStart(event: PointerEvent): void {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    const gridElement = this.inputsGrid?.nativeElement;
    if (!gridElement) return;
    this.resizeStartY = event.clientY;
    const measuredHeight = gridElement.getBoundingClientRect().height;
    this.resizeStartHeight =
      measuredHeight > 0 ? measuredHeight : this.inputsHeight() ?? DEFAULT_INPUTS_HEIGHT;
    this.isResizing.set(true);
    const target = event.currentTarget as HTMLElement | null;
    if (target && typeof target.setPointerCapture === 'function') {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // Ignore pointer capture errors in synthetic test environments.
      }
    }
  }

  onSplitResizeMove(event: PointerEvent): void {
    if (!this.isResizing()) return;
    this.inputsHeight.set(
      this.clampInputsHeight(this.resizeStartHeight + event.clientY - this.resizeStartY),
    );
  }

  onSplitResizeEnd(event: PointerEvent): void {
    if (!this.isResizing()) return;
    this.isResizing.set(false);
    const target = event.currentTarget as HTMLElement | null;
    if (target && typeof target.releasePointerCapture === 'function') {
      try {
        target.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer capture was not active.
      }
    }
  }

  onSplitResizeKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    event.stopPropagation();
    const measuredHeight = this.inputsGrid?.nativeElement.getBoundingClientRect().height;
    const currentHeight =
      this.inputsHeight() ??
      (measuredHeight && measuredHeight > 0 ? measuredHeight : DEFAULT_INPUTS_HEIGHT);
    const direction = event.key === 'ArrowUp' ? -1 : 1;
    this.inputsHeight.set(this.clampInputsHeight(currentHeight + direction * 24));
  }

  private clampInputsHeight(height: number): number {
    const workspaceHeight = this.diffWorkspace?.nativeElement.getBoundingClientRect().height ?? 0;
    const maxHeight =
      workspaceHeight > 0
        ? Math.max(MIN_INPUTS_HEIGHT, workspaceHeight - MIN_RESULT_HEIGHT - RESIZER_ALLOWANCE)
        : 600;
    return Math.round(Math.min(maxHeight, Math.max(MIN_INPUTS_HEIGHT, height)));
  }

  swapSides(): void {
    switch (this.activeMode()) {
      case 'code': {
        const a = this.codeOriginal();
        this.codeOriginal.set(this.codeModified());
        this.codeModified.set(a);
        break;
      }
      case 'json': {
        const a = this.jsonLeft();
        this.jsonLeft.set(this.jsonRight());
        this.jsonRight.set(a);
        break;
      }
      case 'openapi': {
        const a = this.openApiBase();
        this.openApiBase.set(this.openApiTarget());
        this.openApiTarget.set(a);
        break;
      }
      case 'sql': {
        const a = this.sqlSourceDdl();
        this.sqlSourceDdl.set(this.sqlTargetDdl());
        this.sqlTargetDdl.set(a);
        break;
      }
    }
  }

  sortAndFormatJsonInputs(): void {
    try {
      this.jsonLeft.set(sortAndFormatJson(this.jsonLeft()));
      this.jsonRight.set(sortAndFormatJson(this.jsonRight()));
    } catch {
      // Invalid JSON error is surfaced by jsonDiffAnalysis
    }
  }

  copyMigrationScript(): void {
    copyWithSignal(this.sqlDiffResult().migrationScript, this.copiedMigration, 1500);
  }

  downloadMigrationScript(): void {
    downloadTextFile(this.sqlDiffResult().migrationScript, `migration-${this.sqlDialect()}.sql`, 'text/sql');
  }
}
