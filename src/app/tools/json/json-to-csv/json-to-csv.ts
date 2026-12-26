import {
  Component,
  Input,
  computed,
  signal,
  effect,
  inject,
  OnInit,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState } from '../../../core/tool/tool-state';
import { defaultToolStateFor } from '../../../core/tool/tool-state-defaults';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal, downloadTextFile, formatBytes } from '../../../shared/browser-utils';
import {
  CSV_PRESETS,
  CsvPreset,
  csvToJson,
  detectCsvDelimiter,
  detectCsvOrJsonFormat,
  jsonToCsv,
  normalizeCsv,
} from '../../../core/engines/csv-engine';
import { formatJson, minifyJson } from '../../../core/engines/json-engine';

export type CsvConversionMode = 'json-to-csv' | 'csv-to-json';

const DEFAULT_STATE = defaultToolStateFor('json-to-csv')!;

function normalizeDelimiter(raw: unknown): string {
  const str = typeof raw === 'string' && raw.length > 0 ? raw : ',';
  return str === '\\t' ? '\t' : str;
}

@Component({
  selector: 'app-json-to-csv',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor],
  templateUrl: './json-to-csv.html',
  styleUrls: ['./json-to-csv.css'],
})
export class JsonToCsv implements OnInit {
  @Input({ required: true }) instanceId!: string;

  private readonly route = inject(ActivatedRoute, { optional: true });
  private toolState = signal<ToolState | null>(null);

  mode = computed<CsvConversionMode>(
    () => this.toolState()?.state().options['mode'] ?? DEFAULT_STATE.options['mode'],
  );
  input = computed<string>(() => {
    const state = this.toolState()?.state();
    return (
      state?.input['document'] ??
      state?.input['jsonInput'] ??
      state?.input['csvInput'] ??
      DEFAULT_STATE.input['document']
    );
  });
  result = computed<string>(() => this.toolState()?.state().output['document'] ?? '');
  errorMessage = computed<string>(() => this.toolState()?.state().output['errorMessage'] ?? '');
  copied = signal<boolean>(false);
  rowCount = signal<number>(0);
  activePreset = computed<string>(
    () => this.toolState()?.state().input['activePreset'] ?? DEFAULT_STATE.input['activePreset'],
  );
  private lastInputVal: string | undefined;
  private lastMode: CsvConversionMode | undefined;
  private lastOptionsSignature = '';

  private readonly examplePreset: CsvPreset = CSV_PRESETS[0];

  constructor(private instanceService: InstanceService) {
    effect(() => {
      const cfg = this.options();
      const curInput = this.input();
      const curMode = this.mode();
      const optSig = JSON.stringify(cfg);
      if (curInput === this.lastInputVal && curMode === this.lastMode && optSig === this.lastOptionsSignature) {
        return;
      }
      this.lastInputVal = curInput;
      this.lastMode = curMode;
      this.lastOptionsSignature = optSig;
      this.runConversion(curInput, curMode, cfg);
    });
  }

  options = computed(() => {
    return this.toolState()?.state().options ?? DEFAULT_STATE.options;
  });

  inputLanguage = computed(() => (this.mode() === 'json-to-csv' ? 'json' : 'plaintext'));
  outputLanguage = computed(() => (this.mode() === 'json-to-csv' ? 'plaintext' : 'json'));

  stats = computed(() => {
    const inText = this.input();
    const outText = this.result();
    if (!inText && !outText) return null;

    const inBytes = new Blob([inText]).size;
    const outBytes = new Blob([outText]).size;
    const inLines = inText ? inText.split('\n').length : 0;
    const outLines = outText ? outText.split('\n').length : 0;
    const diffPct = inBytes > 0 ? Math.round(((outBytes - inBytes) / inBytes) * 100) : 0;

    return {
      inBytes,
      outBytes,
      inLines,
      outLines,
      diffPct,
      rowCount: this.rowCount(),
    };
  });

  ngOnInit(): void {
    const state = new ToolState(this.instanceService, this.instanceId);
    this.toolState.set(state);

    const snapshot = state.state();
    if (snapshot.input['document'] === undefined) {
      if (typeof snapshot.input['jsonInput'] === 'string') {
        state.updateInput({ document: snapshot.input['jsonInput'], activePreset: '' });
      } else if (typeof snapshot.input['csvInput'] === 'string') {
        state.updateInput({ document: snapshot.input['csvInput'], activePreset: '' });
        state.updateOptions({ mode: 'csv-to-json' });
      }
    }

    const queryMode = this.route?.snapshot?.queryParamMap?.get('mode');
    if (queryMode === 'csv-to-json' || queryMode === 'json-to-csv') {
      if (this.mode() !== queryMode) {
        this.setMode(queryMode);
        return;
      }
    }

    this.convert();
  }

  setMode(newMode: CsvConversionMode): void {
    if (this.mode() === newMode) return;
    this.switchModeAndContent(newMode);
  }

  swapDirection(): void {
    const newMode: CsvConversionMode =
      this.mode() === 'json-to-csv' ? 'csv-to-json' : 'json-to-csv';
    this.switchModeAndContent(newMode);
  }

  private switchModeAndContent(newMode: CsvConversionMode): void {
    const prevResult = this.result();
    const prevInput = this.input();
    const isExampleActive = this.activePreset() === this.examplePreset.name;

    this.toolState()?.updateOptions({ mode: newMode });

    if (prevResult && !this.errorMessage()) {
      this.updateInput(prevResult);
      this.runConversion(prevResult, newMode, this.options());
    } else if (
      isExampleActive &&
      prevInput === (newMode === 'csv-to-json' ? this.examplePreset.json : this.examplePreset.csv)
    ) {
      const nextInput = newMode === 'csv-to-json' ? this.examplePreset.csv : this.examplePreset.json;
      this.updateInput(nextInput);
      this.runConversion(nextInput, newMode, this.options());
    } else if (prevInput) {
      this.runConversion(prevInput, newMode, this.options());
    }
  }

  onInputChange(val: string): void {
    this.updateInput(val);
    this.runConversion(val, this.mode(), this.options());
  }

  private updateInput(document: string, activePreset = this.activePreset()): void {
    this.toolState()?.updateInput({ document, activePreset });
  }

  convert(): void {
    this.runConversion(this.input(), this.mode(), this.options());
  }

  private runConversion(
    inputVal: string,
    mode: CsvConversionMode,
    cfg: Record<string, any>,
  ): void {
    if (!inputVal || !inputVal.trim()) {
      this.rowCount.set(0);
      this.toolState()?.updateOutput({ document: '', errorMessage: '' });
      return;
    }

    const delimiter = normalizeDelimiter(cfg['delimiter']);

    try {
      if (mode === 'json-to-csv') {
        const res = jsonToCsv(inputVal, {
          delimiter,
          includeHeader: cfg['includeHeader'] ?? true,
          flattenNested: cfg['flattenNested'] ?? true,
          escapeFormulaInjection: cfg['escapeFormula'] !== false,
        });
        this.rowCount.set(res.rowCount);
        this.toolState()?.updateOutput({ document: res.csv, errorMessage: '' });
      } else {
        const indent = cfg['indent'] === '4 spaces' ? 4 : 2;
        const res = csvToJson(inputVal, {
          delimiter,
          hasHeader: cfg['hasHeader'] ?? true,
          unflattenNested: cfg['unflattenNested'] ?? true,
          inferTypes: cfg['inferTypes'] ?? true,
          trimFields: Boolean(cfg['trimFields']),
          indent,
          sortKeys: Boolean(cfg['sortKeys']),
          compact: Boolean(cfg['compactJson']),
        });
        this.rowCount.set(res.rowCount);
        this.toolState()?.updateOutput({ document: res.json, errorMessage: '' });
      }
    } catch (err) {
      this.rowCount.set(0);
      this.toolState()?.updateOutput({ errorMessage: (err as Error).message });
    }
  }

  loadExample(): void {
    if (this.mode() === 'json-to-csv') {
      this.updateInput(this.examplePreset.json, this.examplePreset.name);
    } else {
      this.updateInput(this.examplePreset.csv, this.examplePreset.name);
    }
    this.convert();
  }

  formatInput(): void {
    const val = this.input();
    if (!val.trim()) return;

    try {
      if (this.mode() === 'json-to-csv') {
        const indent = this.options()['indent'] === '4 spaces' ? 4 : 2;
        this.updateInput(formatJson(val, { indent }));
      } else {
        const delimiter = normalizeDelimiter(this.options()['delimiter']);
        this.updateInput(normalizeCsv(val, delimiter));
      }
      this.toolState()?.updateOutput({ errorMessage: '' });
    } catch (err) {
      this.toolState()?.updateOutput({
        errorMessage: `Cannot format input: ${(err as Error).message}`,
      });
    }
  }

  minifyInput(): void {
    const val = this.input();
    if (!val.trim()) return;

    try {
      if (this.mode() === 'json-to-csv') {
        this.updateInput(minifyJson(val));
      }
      this.toolState()?.updateOutput({ errorMessage: '' });
    } catch (err) {
      this.toolState()?.updateOutput({
        errorMessage: `Cannot minify input: ${(err as Error).message}`,
      });
    }
  }

  clear(): void {
    this.rowCount.set(0);
    this.updateInput('', '');
    this.toolState()?.updateOutput({ document: '', errorMessage: '' });
  }

  copyResult(): void {
    copyWithSignal(this.result(), this.copied);
  }

  downloadResult(): void {
    const text = this.result();
    if (!text) return;

    if (this.outputLanguage() === 'json') {
      downloadTextFile(text, 'output.json', 'application/json');
      return;
    }

    const delimiter = normalizeDelimiter(this.options()['delimiter']);
    const isTsv = delimiter === '\t';
    downloadTextFile(
      text,
      isTsv ? 'output.tsv' : 'output.csv',
      isTsv ? 'text/tab-separated-values' : 'text/csv',
    );
  }

  handleFileUpload(event: Event): void {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = reader.result as string;
      if (content) {
        const lowerName = file.name.toLowerCase();
        if (lowerName.endsWith('.tsv')) {
          this.toolState()?.updateOptions({ mode: 'csv-to-json', delimiter: '\\t' });
        } else if (lowerName.endsWith('.csv')) {
          const detectedDelim = detectCsvDelimiter(content);
          this.toolState()?.updateOptions({
            mode: 'csv-to-json',
            delimiter: detectedDelim === '\t' ? '\\t' : detectedDelim,
          });
        } else if (lowerName.endsWith('.json')) {
          this.toolState()?.updateOptions({ mode: 'json-to-csv' });
        } else {
          const detected = detectCsvOrJsonFormat(content);
          if (detected === 'csv') {
            const detectedDelim = detectCsvDelimiter(content);
            this.toolState()?.updateOptions({
              mode: 'csv-to-json',
              delimiter: detectedDelim === '\t' ? '\\t' : detectedDelim,
            });
          } else if (detected === 'json') {
            this.toolState()?.updateOptions({ mode: 'json-to-csv' });
          }
        }
        this.updateInput(content, '');
        this.convert();
      }
      target.value = '';
    };
    reader.readAsText(file);
  }

  formatBytes(bytes: number): string {
    return formatBytes(bytes);
  }
}
