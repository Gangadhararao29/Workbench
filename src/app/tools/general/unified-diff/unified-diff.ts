import {
  Component,
  Injector,
  Input,
  OnInit,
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
  renderSideBySide = signal(true);

  // Code mode
  codeLanguage = signal('typescript');
  codeOriginal = signal('');
  codeModified = signal('');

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
  sqlIncludeDrops = signal(true);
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
    this.codeLanguage.set(state.options['codeLanguage'] ?? 'typescript');
    this.jsonViewMode.set(state.options['jsonViewMode'] ?? 'visual');
    this.openApiFilter.set(state.options['openApiFilter'] ?? 'all');
    this.openApiView.set(state.options['openApiView'] ?? 'changes');
    this.sqlDialect.set(state.options['sqlDialect'] ?? 'tsql');
    this.sqlIncludeDrops.set(state.options['sqlIncludeDrops'] ?? true);
    this.sqlWrapTx.set(state.options['sqlWrapTx'] ?? true);
    this.sqlView.set(state.options['sqlView'] ?? 'summary');
  }

  setMode(mode: UnifiedDiffMode): void {
    this.activeMode.set(mode);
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
