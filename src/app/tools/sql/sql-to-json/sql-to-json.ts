import { Component, Injector, Input, OnInit, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal, formatBytes } from '../../../shared/browser-utils';
import {
  SAMPLE_SQL_TO_JSON_INPUT,
  convertSqlGridToJson,
  type SqlToJsonOutputFormat,
} from '../../../core/engines/sql-to-json-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, type ToolStateSnapshot } from '../../../core/tool/tool-state';
import { defaultToolStateFor } from '../../../core/tool/tool-state-defaults';

const DEFAULT_SNAPSHOT = defaultToolStateFor('sql-to-json') ?? {
  input: { document: SAMPLE_SQL_TO_JSON_INPUT },
  output: { document: '', errorMessage: '' },
  options: { firstRowAsHeaders: true, outputFormat: 'pretty' },
};

@Component({
  selector: 'app-sql-to-json',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor],
  templateUrl: './sql-to-json.html',
  styleUrls: ['./sql-to-json.css'],
})
export class SqlToJson implements OnInit {
  @Input({ required: true }) instanceId!: string;

  private toolState: ToolState | null = null;

  input = signal<string>(DEFAULT_SNAPSHOT.input['document'] as string);
  firstRowAsHeaders = signal<boolean>(true);
  outputFormat = signal<SqlToJsonOutputFormat>('pretty');
  copied = signal<boolean>(false);

  conversion = computed(() =>
    convertSqlGridToJson(this.input(), {
      firstRowAsHeaders: this.firstRowAsHeaders(),
      outputFormat: this.outputFormat(),
      indent: 2,
    }),
  );

  result = computed(() => this.conversion().json);
  errorMessage = computed(() => this.conversion().error ?? '');
  rowCount = computed(() => this.conversion().rowCount);
  columnCount = computed(() => this.conversion().columnCount);

  outputBytes = computed(() => {
    const out = this.result();
    return out ? new Blob([out]).size : 0;
  });

  constructor(
    private instanceService: InstanceService,
    private injector: Injector,
  ) {}

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'sql-to-json');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: { document: this.input() },
      output: {
        document: this.result(),
        errorMessage: this.errorMessage(),
      },
      options: {
        firstRowAsHeaders: this.firstRowAsHeaders(),
        outputFormat: this.outputFormat(),
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    const doc =
      typeof state.input['document'] === 'string'
        ? state.input['document']
        : (DEFAULT_SNAPSHOT.input['document'] as string);
    this.input.set(doc);

    this.firstRowAsHeaders.set(
      typeof state.options['firstRowAsHeaders'] === 'boolean'
        ? state.options['firstRowAsHeaders']
        : true,
    );

    const fmt = state.options['outputFormat'];
    this.outputFormat.set(fmt === 'minified' ? 'minified' : 'pretty');
  }

  onInputChange(value: string): void {
    this.input.set(value);
  }

  setOutputFormat(format: SqlToJsonOutputFormat): void {
    this.outputFormat.set(format);
  }

  setFirstRowAsHeaders(checked: boolean): void {
    this.firstRowAsHeaders.set(checked);
  }

  loadExample(): void {
    this.input.set(SAMPLE_SQL_TO_JSON_INPUT);
    this.firstRowAsHeaders.set(true);
  }

  clear(): void {
    this.input.set('');
  }

  copyResult(): void {
    copyWithSignal(this.result(), this.copied);
  }

  formatBytes(bytes: number): string {
    return formatBytes(bytes);
  }
}
