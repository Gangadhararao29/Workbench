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
import { dump as dumpYaml, load as loadYaml } from 'js-yaml';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { DiffEditor } from '../../../shared/diff-editor/diff-editor';
import { copyWithSignal } from '../../../shared/browser-utils';
import {
  diffJson,
  sortAndFormatJson,
  sortAndFormatJsonAsync,
} from '../../../core/engines/json-diff-engine';
import {
  LARGE_JSON_WORKER_THRESHOLD,
  formatJson,
  formatJsonAsync,
} from '../../../core/engines/json-engine';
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
import { formatSql } from '../../../core/engines/sql-formatter-engine';
import { formatXml } from '../../../core/engines/xml-formatter-engine';
import { formatCsharp } from '../../../core/engines/csharp-formatter-engine';
import { formatTypescript } from '../../../core/engines/typescript-formatter';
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

const FORMATTABLE_CODE_LANGUAGES = new Set(['json', 'sql', 'xml', 'yaml', 'csharp', 'typescript']);

function areTextsEqual(a: string, b: string, ignoreTrimWhitespace: boolean): boolean {
  if (a === b) return true;
  if (!ignoreTrimWhitespace) return false;
  const normalize = (s: string) =>
    s
      .split(/\r?\n/)
      .map((line) => line.trim())
      .join('\n');
  return normalize(a) === normalize(b);
}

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
  private formatSeq = 0;

  formatError = signal<string | null>(null);
  isFormatting = signal(false);

  // Code mode
  codeLanguage = signal('typescript');
  codeOriginal = signal('');
  codeModified = signal('');

  canFormatCode = computed(() => FORMATTABLE_CODE_LANGUAGES.has(this.codeLanguage()));

  codeIsIdentical = computed(() =>
    areTextsEqual(this.codeOriginal(), this.codeModified(), this.ignoreTrimWhitespace()),
  );

  isLargeInput = computed(() => {
    const mode = this.activeMode();
    if (mode === 'code') return this.codeOriginal().length + this.codeModified().length > 250_000;
    if (mode === 'json') return this.jsonLeft().length + this.jsonRight().length > 250_000;
    if (mode === 'openapi')
      return this.openApiBase().length + this.openApiTarget().length > 250_000;
    return this.sqlSourceDdl().length + this.sqlTargetDdl().length > 250_000;
  });

  // JSON mode
  jsonLeft = signal('');
  jsonRight = signal('');
  jsonViewMode = signal<'visual' | 'semantic'>('visual');
  copiedJsonSummary = signal(false);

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
  sqlView = signal<'summary' | 'script' | 'ddl-diff'>('summary');
  copiedMigration = signal(false);

  jsonDiffAnalysis = computed(() => {
    try {
      const res = diffJson(this.jsonLeft(), this.jsonRight(), { includeFormattedDelta: false });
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
    this.formatSeq++;
    this.formatError.set(null);
    this.isFormatting.set(false);
    this.activeMode.set(mode);
  }

  onInputEdited(target: { set: (value: string) => void }, value: string): void {
    this.formatSeq++;
    if (this.formatError()) {
      this.formatError.set(null);
    }
    target.set(value);
  }

  onSplitResizeStart(event: PointerEvent): void {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    const gridElement = this.inputsGrid?.nativeElement;
    if (!gridElement) return;
    this.resizeStartY = event.clientY;
    const measuredHeight = gridElement.getBoundingClientRect().height;
    this.resizeStartHeight =
      measuredHeight > 0 ? measuredHeight : (this.inputsHeight() ?? DEFAULT_INPUTS_HEIGHT);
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
    const left = this.jsonLeft();
    const right = this.jsonRight();
    const useWorker =
      typeof Worker !== 'undefined' &&
      (left.length >= LARGE_JSON_WORKER_THRESHOLD || right.length >= LARGE_JSON_WORKER_THRESHOLD);

    if (!useWorker) {
      this.formatPairSync(
        left,
        right,
        'JSON A',
        'JSON B',
        (val) => sortAndFormatJson(val),
        (v) => this.jsonLeft.set(v),
        (v) => this.jsonRight.set(v),
      );
      return;
    }

    const seq = ++this.formatSeq;
    this.isFormatting.set(true);
    this.formatError.set(null);
    void this.formatPairAsync(
      seq,
      left,
      right,
      'JSON A',
      'JSON B',
      (val) => sortAndFormatJsonAsync(val),
      (v) => this.jsonLeft.set(v),
      (v) => this.jsonRight.set(v),
    );
  }

  formatCodeInputs(): void {
    const lang = this.codeLanguage();
    const left = this.codeOriginal();
    const right = this.codeModified();

    if (lang === 'typescript') {
      const seq = ++this.formatSeq;
      this.isFormatting.set(true);
      this.formatError.set(null);
      void this.formatPairAsync(
        seq,
        left,
        right,
        'Code A',
        'Code B',
        (val) => (val.trim() ? formatTypescript(val) : Promise.resolve('')),
        (v) => this.codeOriginal.set(v),
        (v) => this.codeModified.set(v),
      );
      return;
    }

    if (
      lang === 'json' &&
      typeof Worker !== 'undefined' &&
      (left.length >= LARGE_JSON_WORKER_THRESHOLD || right.length >= LARGE_JSON_WORKER_THRESHOLD)
    ) {
      const seq = ++this.formatSeq;
      this.isFormatting.set(true);
      this.formatError.set(null);
      void this.formatPairAsync(
        seq,
        left,
        right,
        'Code A',
        'Code B',
        (val) => (val.trim() ? formatJsonAsync(val, { indent: 2 }) : Promise.resolve('')),
        (v) => this.codeOriginal.set(v),
        (v) => this.codeModified.set(v),
      );
      return;
    }

    this.formatPairSync(
      left,
      right,
      'Code A',
      'Code B',
      (val) => this.formatByLanguage(val, lang),
      (v) => this.codeOriginal.set(v),
      (v) => this.codeModified.set(v),
    );
  }

  copyJsonSummary(): void {
    copyWithSignal(this.jsonDiffAnalysis().summary, this.copiedJsonSummary, 1500);
  }

  private formatByLanguage(val: string, lang: string): string {
    if (!val.trim()) return '';
    switch (lang) {
      case 'json':
        return formatJson(val, { indent: 2 });
      case 'sql':
        return formatSql(val, { dialect: 'sql' });
      case 'xml':
        return formatXml(val, { indent: 2 });
      case 'csharp':
        return formatCsharp(val);
      case 'yaml':
        return dumpYaml(loadYaml(val), { indent: 2, noRefs: true, lineWidth: 120 }).trimEnd();
      default:
        return val;
    }
  }

  private formatPairSync(
    left: string,
    right: string,
    leftLabel: string,
    rightLabel: string,
    formatter: (val: string) => string,
    setLeft: (val: string) => void,
    setRight: (val: string) => void,
  ): void {
    const errors: string[] = [];
    if (left.trim()) {
      try {
        const nextLeft = formatter(left);
        if (nextLeft !== left) setLeft(nextLeft);
      } catch (err) {
        errors.push(`${leftLabel}: ${(err as Error).message}`);
      }
    }
    if (right.trim()) {
      try {
        const nextRight = formatter(right);
        if (nextRight !== right) setRight(nextRight);
      } catch (err) {
        errors.push(`${rightLabel}: ${(err as Error).message}`);
      }
    }
    this.formatError.set(errors.length > 0 ? errors.join(' | ') : null);
  }

  private async formatPairAsync(
    seq: number,
    left: string,
    right: string,
    leftLabel: string,
    rightLabel: string,
    formatter: (val: string) => Promise<string>,
    setLeft: (val: string) => void,
    setRight: (val: string) => void,
  ): Promise<void> {
    const errors: string[] = [];
    const [leftRes, rightRes] = await Promise.allSettled([
      left.trim() ? formatter(left) : Promise.resolve(left),
      right.trim() ? formatter(right) : Promise.resolve(right),
    ]);
    if (seq !== this.formatSeq) return;

    if (leftRes.status === 'fulfilled') {
      if (leftRes.value !== left) setLeft(leftRes.value);
    } else {
      errors.push(`${leftLabel}: ${(leftRes.reason as Error)?.message ?? String(leftRes.reason)}`);
    }

    if (rightRes.status === 'fulfilled') {
      if (rightRes.value !== right) setRight(rightRes.value);
    } else {
      errors.push(
        `${rightLabel}: ${(rightRes.reason as Error)?.message ?? String(rightRes.reason)}`,
      );
    }

    this.isFormatting.set(false);
    this.formatError.set(errors.length > 0 ? errors.join(' | ') : null);
  }

  copyMigrationScript(): void {
    copyWithSignal(this.sqlDiffResult().migrationScript, this.copiedMigration, 1500);
  }
}
