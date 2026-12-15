import {
  Component,
  ElementRef,
  Injector,
  Input,
  OnDestroy,
  OnInit,
  computed,
  signal,
  viewChildren,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal } from '../../../shared/browser-utils';
import { formatJson } from '../../../core/engines/json-engine';
import {
  SAMPLE_JSON_TO_SQL,
  formatSqlTableName,
  generateSqlFromJson,
  mergeJsonSqlColumns,
  parseJsonForSql,
  type JsonSqlColumn,
  type JsonSqlDialect,
  type JsonSqlInsertGuard,
  type JsonSqlOutputFormat,
  type JsonSqlTab,
  type JsonSqlUpsertStrategy,
} from '../../../core/engines/json-to-sql-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, type ToolStateSnapshot } from '../../../core/tool/tool-state';
import { defaultToolStateFor } from '../../../core/tool/tool-state-defaults';

const OUTPUT_TAB_ORDER: readonly JsonSqlTab[] = ['insert', 'update', 'upsert'];
const VALID_DIALECTS = new Set<JsonSqlDialect>(['tsql', 'postgres', 'mysql', 'sqlite']);
const VALID_FORMATS = new Set<JsonSqlOutputFormat>(['formatted', 'compact', 'minified']);
const VALID_GUARDS = new Set<JsonSqlInsertGuard>(['none', 'if_not_exists']);
const VALID_UPSERT_STRATEGIES = new Set<JsonSqlUpsertStrategy>(['if_exists', 'merge']);

const DEFAULT_SNAPSHOT = defaultToolStateFor('json-to-sql') ?? {
  input: { document: SAMPLE_JSON_TO_SQL, tableName: 'dbo.Users', columns: null },
  output: { document: '' },
  options: {
    dialect: 'tsql',
    activeOutputTab: 'insert',
    outputFormat: 'formatted',
    quoteIdentifiers: true,
    insertGuard: 'none',
    upsertStrategy: 'if_exists',
  },
};

@Component({
  selector: 'app-json-to-sql',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor],
  templateUrl: './json-to-sql.html',
  styleUrls: ['./json-to-sql.css'],
})
export class JsonToSql implements OnInit, OnDestroy {
  @Input({ required: true }) instanceId!: string;

  private toolState: ToolState | null = null;
  private parseTimer: ReturnType<typeof setTimeout> | null = null;
  private tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('outputTabBtn');

  jsonInput = signal<string>(DEFAULT_SNAPSHOT.input['document'] as string);
  tableName = signal<string>(DEFAULT_SNAPSHOT.input['tableName'] as string);
  records = signal<Record<string, unknown>[]>([]);
  columns = signal<JsonSqlColumn[]>([]);
  parseError = signal<string | null>(null);

  dialect = signal<JsonSqlDialect>('tsql');
  activeOutputTab = signal<JsonSqlTab>('insert');
  outputFormat = signal<JsonSqlOutputFormat>('formatted');
  quoteIdentifiers = signal<boolean>(true);
  insertGuard = signal<JsonSqlInsertGuard>('none');
  upsertStrategy = signal<JsonSqlUpsertStrategy>('if_exists');
  copied = signal<boolean>(false);

  formattedTableName = computed(() =>
    formatSqlTableName(this.tableName(), this.dialect(), this.quoteIdentifiers()),
  );

  allSelectedInInsert = computed(
    () => this.columns().length > 0 && this.columns().every((c) => c.selectedInInsert),
  );
  allSelectedInSet = computed(
    () => this.columns().length > 0 && this.columns().every((c) => c.selectedInSet),
  );
  allSelectedInWhere = computed(
    () => this.columns().length > 0 && this.columns().every((c) => c.selectedInWhere),
  );

  generatedSql = computed(() =>
    generateSqlFromJson(this.records(), {
      tableName: this.tableName(),
      dialect: this.dialect(),
      tab: this.activeOutputTab(),
      columns: this.columns(),
      quoteIdentifiers: this.quoteIdentifiers(),
      insertGuard: this.insertGuard(),
      upsertStrategy: this.upsertStrategy(),
      outputFormat: this.outputFormat(),
    }),
  );

  constructor(
    private instanceService: InstanceService,
    private injector: Injector,
  ) {}

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'json-to-sql');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
  }

  ngOnDestroy(): void {
    if (this.parseTimer) {
      clearTimeout(this.parseTimer);
      this.parseTimer = null;
    }
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        document: this.jsonInput(),
        tableName: this.tableName(),
        columns: this.columns(),
      },
      output: { document: this.generatedSql() },
      options: {
        dialect: this.dialect(),
        activeOutputTab: this.activeOutputTab(),
        outputFormat: this.outputFormat(),
        quoteIdentifiers: this.quoteIdentifiers(),
        insertGuard: this.insertGuard(),
        upsertStrategy: this.upsertStrategy(),
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    const rawDoc =
      typeof state.input['document'] === 'string'
        ? state.input['document']
        : (DEFAULT_SNAPSHOT.input['document'] as string);
    const rawTable =
      typeof state.input['tableName'] === 'string'
        ? state.input['tableName']
        : (DEFAULT_SNAPSHOT.input['tableName'] as string);

    this.jsonInput.set(rawDoc);
    this.tableName.set(rawTable);

    const savedDialect = state.options['dialect'] as JsonSqlDialect;
    this.dialect.set(VALID_DIALECTS.has(savedDialect) ? savedDialect : 'tsql');

    const savedTab = state.options['activeOutputTab'] as JsonSqlTab;
    this.activeOutputTab.set(OUTPUT_TAB_ORDER.includes(savedTab) ? savedTab : 'insert');

    const savedFmt = state.options['outputFormat'] as JsonSqlOutputFormat;
    this.outputFormat.set(VALID_FORMATS.has(savedFmt) ? savedFmt : 'formatted');

    this.quoteIdentifiers.set(
      typeof state.options['quoteIdentifiers'] === 'boolean'
        ? state.options['quoteIdentifiers']
        : true,
    );

    const savedGuard = state.options['insertGuard'] as JsonSqlInsertGuard;
    this.insertGuard.set(VALID_GUARDS.has(savedGuard) ? savedGuard : 'none');

    const savedUpsert = state.options['upsertStrategy'] as JsonSqlUpsertStrategy;
    this.upsertStrategy.set(
      VALID_UPSERT_STRATEGIES.has(savedUpsert) ? savedUpsert : 'if_exists',
    );

    const savedCols = Array.isArray(state.input['columns'])
      ? (state.input['columns'] as JsonSqlColumn[])
      : [];
    this.parseJson(rawDoc, savedCols);
  }

  onJsonInputChange(value: string): void {
    this.jsonInput.set(value);
    if (this.parseTimer) clearTimeout(this.parseTimer);
    this.parseTimer = setTimeout(() => {
      this.parseTimer = null;
      this.parseJson(value, this.columns());
    }, 150);
  }

  parseJsonNow(): void {
    if (this.parseTimer) {
      clearTimeout(this.parseTimer);
      this.parseTimer = null;
    }
    this.parseJson(this.jsonInput(), this.columns());
  }

  private parseJson(raw: string, existingColumns: JsonSqlColumn[]): void {
    const parsed = parseJsonForSql(raw);
    this.parseError.set(parsed.error);
    this.records.set(parsed.records);
    if (parsed.error || parsed.columns.length === 0) {
      this.columns.set([]);
      return;
    }
    this.columns.set(mergeJsonSqlColumns(parsed.columns, existingColumns));
  }

  loadExample(): void {
    this.jsonInput.set(SAMPLE_JSON_TO_SQL);
    this.tableName.set('dbo.Users');
    this.parseJson(SAMPLE_JSON_TO_SQL, []);
  }

  beautifyJson(): void {
    const raw = this.jsonInput().trim();
    if (!raw) return;
    try {
      const formatted = formatJson(raw, { indent: 2 });
      this.jsonInput.set(formatted);
      this.parseJson(formatted, this.columns());
    } catch (err) {
      this.parseError.set((err as Error).message);
    }
  }

  clearInput(): void {
    if (this.parseTimer) {
      clearTimeout(this.parseTimer);
      this.parseTimer = null;
    }
    this.jsonInput.set('');
    this.records.set([]);
    this.columns.set([]);
    this.parseError.set(null);
  }

  resetColumnDefaults(): void {
    this.parseJson(this.jsonInput(), []);
  }

  toggleAllInsert(checked: boolean): void {
    this.columns.update((cols) => cols.map((c) => ({ ...c, selectedInInsert: checked })));
  }

  toggleAllSet(checked: boolean): void {
    this.columns.update((cols) => cols.map((c) => ({ ...c, selectedInSet: checked })));
  }

  toggleAllWhere(checked: boolean): void {
    this.columns.update((cols) => cols.map((c) => ({ ...c, selectedInWhere: checked })));
  }

  updateColumnFlag(
    index: number,
    field: 'selectedInInsert' | 'selectedInSet' | 'selectedInWhere',
    checked: boolean,
  ): void {
    this.columns.update((cols) =>
      cols.map((col, idx) => (idx === index ? { ...col, [field]: checked } : col)),
    );
  }

  setOutputTab(tab: JsonSqlTab): void {
    this.activeOutputTab.set(tab);
  }

  onOutputTabKeydown(event: KeyboardEvent, currentTab: JsonSqlTab): void {
    const currentIndex = OUTPUT_TAB_ORDER.indexOf(currentTab);
    if (currentIndex === -1) return;

    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % OUTPUT_TAB_ORDER.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + OUTPUT_TAB_ORDER.length) % OUTPUT_TAB_ORDER.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = OUTPUT_TAB_ORDER.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = OUTPUT_TAB_ORDER[nextIndex];
    this.setOutputTab(nextTab);
    const btn = this.tabButtons()[nextIndex]?.nativeElement;
    btn?.focus();
    btn?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  setDialect(dialect: JsonSqlDialect): void {
    this.dialect.set(dialect);
  }

  setOutputFormat(format: JsonSqlOutputFormat): void {
    this.outputFormat.set(format);
  }

  copySql(): void {
    copyWithSignal(this.generatedSql(), this.copied);
  }
}
