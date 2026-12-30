import { Component, DoCheck, Input, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  GuidCasing,
  GuidFormat,
  GuidInspection,
  GuidVersion,
  GuidWrapper,
  formatGuids,
  generateGuids,
  generateUuidV7,
  inspectGuid,
  parseGuid,
  parseMultipleGuids,
} from '../../../core/engines/guid-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import { copyTextToClipboard, downloadTextFile } from '../../../shared/browser-utils';
import { HighlightedCode } from '../../../shared/highlighted-code/highlighted-code';
import type { HighlightLanguage } from '../../../core/engines/code-highlight-engine';

export type GuidToolTab = 'generate' | 'convert';

export interface GuidInspectorRow {
  key: string;
  label: string;
  hint: string;
  value: string;
}

@Component({
  selector: 'app-guid-generator',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatIconModule, MatTooltipModule, HighlightedCode],
  templateUrl: './guid-generator.html',
  styleUrls: ['./guid-generator.css'],
})
export class GuidGenerator implements OnInit, DoCheck, OnDestroy {
  @Input({ required: true }) instanceId!: string;
  private toolState: ToolState | null = null;
  private stateFingerprint = '';
  private copyTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCopyAnnouncement = '';

  constructor(private instanceService: InstanceService) {}

  readonly countPresets = [1, 5, 10, 25, 50, 100];
  readonly formatOptions: { value: GuidFormat; label: string }[] = [
    { value: 'plain', label: 'Plain text' },
    { value: 'csv', label: 'Comma-separated' },
    { value: 'sql', label: 'SQL IN' },
    { value: 'csharp', label: 'C# array' },
    { value: 'json', label: 'JSON array' },
    { value: 'typescript', label: 'TypeScript array' },
    { value: 'base64', label: 'Base64 (16 bytes)' },
  ];
  readonly versionOptions: { value: GuidVersion; label: string }[] = [
    { value: 'v4', label: 'v4 (Random)' },
    { value: 'v7', label: 'v7 (Time-ordered)' },
    { value: 'nil', label: 'Nil' },
    { value: 'max', label: 'Max' },
  ];
  readonly wrapperOptions: { value: GuidWrapper; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'braces', label: '{ Braces }' },
    { value: 'parens', label: '( Parens )' },
    { value: 'urn', label: 'urn:uuid:' },
  ];

  activeTab = signal<GuidToolTab>('generate');

  // Generator state (count, casing, format kept as public properties for state-test compatibility)
  count = 5;
  version: GuidVersion = 'v4';
  casing: GuidCasing = 'lower';
  format: GuidFormat = 'plain';
  hyphens = true;
  wrapper: GuidWrapper = 'none';
  rawGuids: string[] = [];
  result = signal('');

  // Converter & Inspector state
  convertInput = signal('');
  convertFormat = signal<GuidFormat>('sql');
  convertCasing = signal<GuidCasing>('lower');
  convertHyphens = signal<boolean>(true);
  convertWrapper = signal<GuidWrapper>('none');

  // Copy feedback state
  copiedKey = signal<string | null>(null);
  copyFailedKey = signal<string | null>(null);
  copyAnnouncement = signal('');

  readonly singleParsed = computed(() => {
    const raw = this.convertInput().trim();
    if (!raw) return null;
    const direct = parseGuid(raw);
    if (direct.isValid) {
      return inspectGuid(direct.canonical);
    }
    return null;
  });

  readonly batchParsed = computed(() => {
    const raw = this.convertInput().trim();
    if (!raw || this.singleParsed()) {
      return { guids: [] as string[], invalidTokens: [] as string[] };
    }
    return parseMultipleGuids(raw);
  });

  readonly singleInvalidInspection = computed<GuidInspection | null>(() => {
    const raw = this.convertInput().trim();
    if (!raw || this.singleParsed()) return null;
    if (this.batchParsed().guids.length > 0) return null;
    return inspectGuid(raw);
  });

  readonly inspectorRows = computed<GuidInspectorRow[]>(() => {
    const inspected = this.singleParsed();
    if (!inspected?.isValid || !inspected.formats) return [];
    const f = inspected.formats;
    return [
      { key: 'standard', label: 'Standard (D)', hint: 'Canonical 8-4-4-4-12 lowercase', value: f.standard },
      { key: 'uppercase', label: 'Uppercase', hint: 'Standard format in uppercase', value: f.uppercase },
      { key: 'noHyphens', label: 'Digits Only (N)', hint: '32 hexadecimal characters', value: f.noHyphens },
      { key: 'braces', label: 'Braces (B)', hint: 'Registry / COM style', value: f.braces },
      { key: 'parentheses', label: 'Parentheses (P)', hint: 'Wrapped in parentheses', value: f.parentheses },
      { key: 'urn', label: 'URN', hint: 'RFC 8141 / 4122 namespace URN', value: f.urn },
      { key: 'base64', label: 'Base64', hint: '16-byte RFC 4122 big-endian', value: f.base64 },
      { key: 'csharpGuid', label: 'C# Guid.Parse', hint: '.NET initialization expression', value: f.csharpGuid },
      { key: 'hexBytes', label: 'Hex Bytes', hint: '16 raw byte literals', value: f.hexBytes },
    ];
  });

  readonly batchConvertedOutput = computed(() => {
    const parsed = this.batchParsed();
    if (parsed.guids.length === 0) return '';
    return formatGuids(parsed.guids, {
      format: this.convertFormat(),
      casing: this.convertCasing(),
      hyphens: this.convertHyphens(),
      wrapper: this.convertWrapper(),
    });
  });

  readonly generatedCountDisplay = computed(() => {
    if (this.rawGuids.length > 0) return this.rawGuids.length;
    const text = this.result().trim();
    if (!text) return 0;
    return parseMultipleGuids(text).guids.length;
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'guid-generator');
    this.restoreToolState(this.toolState.state());

    if (!this.result() && this.rawGuids.length === 0) {
      this.generate();
    }

    this.stateFingerprint = JSON.stringify(this.readToolState());
  }

  ngDoCheck(): void {
    const snapshot = this.readToolState();
    const fingerprint = JSON.stringify(snapshot);
    if (!this.toolState || fingerprint === this.stateFingerprint) return;
    this.stateFingerprint = fingerprint;
    this.toolState.save(snapshot);
  }

  ngOnDestroy(): void {
    if (this.copyTimer) clearTimeout(this.copyTimer);
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        count: this.count,
        rawGuids: this.rawGuids,
        convertInput: this.convertInput(),
      },
      output: { result: this.result() },
      options: {
        activeTab: this.activeTab(),
        version: this.version,
        casing: this.casing,
        format: this.format,
        hyphens: this.hyphens,
        wrapper: this.wrapper,
        convertFormat: this.convertFormat(),
        convertCasing: this.convertCasing(),
        convertHyphens: this.convertHyphens(),
        convertWrapper: this.convertWrapper(),
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    const restoredCount = Math.trunc(Number(state.input['count']));
    this.count = Number.isFinite(restoredCount) && restoredCount > 0 ? Math.min(1000, restoredCount) : 5;
    const restoredRawGuids = state.input['rawGuids'];
    const restoredGuids = Array.isArray(restoredRawGuids)
      ? restoredRawGuids.flatMap((value) => {
          if (typeof value !== 'string') return [];
          const parsed = parseGuid(value);
          return parsed.isValid ? [parsed.canonical] : [];
        })
      : [];
    const hasInvalidRestoredGuids =
      restoredRawGuids !== undefined &&
      (!Array.isArray(restoredRawGuids) || restoredGuids.length !== restoredRawGuids.length);
    this.rawGuids = restoredGuids;
    this.convertInput.set(typeof state.input['convertInput'] === 'string' ? state.input['convertInput'] : '');

    this.activeTab.set(state.options['activeTab'] === 'convert' ? 'convert' : 'generate');
    this.version =
      this.versionOptions.find((option) => option.value === state.options['version'])?.value ?? 'v4';
    this.casing = state.options['casing'] === 'upper' ? 'upper' : 'lower';
    this.format =
      this.formatOptions.find((option) => option.value === state.options['format'])?.value ?? 'plain';
    this.hyphens = state.options['hyphens'] !== false;
    this.wrapper =
      this.wrapperOptions.find((option) => option.value === state.options['wrapper'])?.value ?? 'none';

    this.convertFormat.set(
      this.formatOptions.find((option) => option.value === state.options['convertFormat'])?.value ??
        'sql',
    );
    this.convertCasing.set(state.options['convertCasing'] === 'upper' ? 'upper' : 'lower');
    this.convertHyphens.set(state.options['convertHyphens'] !== false);
    this.convertWrapper.set(
      this.wrapperOptions.find((option) => option.value === state.options['convertWrapper'])?.value ??
        'none',
    );

    this.result.set(
      !hasInvalidRestoredGuids && typeof state.output['result'] === 'string'
        ? state.output['result']
        : '',
    );
  }

  setTab(tab: GuidToolTab): void {
    this.activeTab.set(tab);
    this.saveToolState();
  }

  onTabKeydown(event: KeyboardEvent, current: GuidToolTab): void {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next: GuidToolTab = current === 'generate' ? 'convert' : 'generate';
      this.setTab(next);
      const nextId = next === 'generate' ? 'tab-guid-generate' : 'tab-guid-convert';
      document.getElementById(nextId)?.focus();
    }
  }

  setCount(count: number): void {
    const parsed = Math.trunc(Number(count));
    this.count = Number.isFinite(parsed) && parsed > 0 ? Math.min(1000, parsed) : 1;
    this.saveToolState();
  }

  setQuickCount(count: number): void {
    this.count = count;
    this.generate();
  }

  setVersion(version: GuidVersion): void {
    this.version = version;
    this.generate();
  }

  setCasing(casing: GuidCasing): void {
    this.casing = casing;
    this.reformatGeneratedIfAvailable();
    this.saveToolState();
  }

  setFormat(format: GuidFormat): void {
    this.format = format;
    this.reformatGeneratedIfAvailable();
    this.saveToolState();
  }

  setHyphens(hyphens: boolean): void {
    this.hyphens = hyphens;
    this.reformatGeneratedIfAvailable();
    this.saveToolState();
  }

  setWrapper(wrapper: GuidWrapper): void {
    this.wrapper = wrapper;
    this.reformatGeneratedIfAvailable();
    this.saveToolState();
  }

  private reformatGeneratedIfAvailable(): void {
    if (this.rawGuids.length > 0) {
      this.result.set(
        formatGuids(this.rawGuids, {
          format: this.format,
          casing: this.casing,
          hyphens: this.hyphens,
          wrapper: this.wrapper,
        }),
      );
    }
  }

  private saveToolState(): void {
    if (!this.toolState) return;
    const snapshot = this.readToolState();
    this.stateFingerprint = JSON.stringify(snapshot);
    this.toolState.save(snapshot);
  }

  generate(): void {
    const safeCount = Math.max(1, Math.min(1000, Math.trunc(Number(this.count) || 1)));
    this.count = safeCount;
    this.rawGuids = generateGuids(safeCount, this.version);
    this.result.set(
      formatGuids(this.rawGuids, {
        format: this.format,
        casing: this.casing,
        hyphens: this.hyphens,
        wrapper: this.wrapper,
      }),
    );
    this.saveToolState();
  }

  reset(): void {
    this.count = 5;
    this.version = 'v4';
    this.casing = 'lower';
    this.format = 'plain';
    this.hyphens = true;
    this.wrapper = 'none';
    this.generate();
  }

  useGeneratedInConverter(): void {
    const source = this.rawGuids.length > 0 ? this.rawGuids.join('\n') : this.result();
    if (!source) return;
    this.convertInput.set(source);
    this.setTab('convert');
  }

  loadSample(kind: 'v4' | 'v7' | 'batch'): void {
    if (kind === 'v4') {
      this.convertInput.set(`{${crypto.randomUUID().toUpperCase()}}`);
    } else if (kind === 'v7') {
      this.convertInput.set(generateUuidV7());
    } else {
      const sample = generateGuids(4, 'v4');
      this.convertInput.set(sample.join('\n'));
    }
    this.saveToolState();
  }

  clearConverter(): void {
    this.convertInput.set('');
    this.saveToolState();
  }

  formatLabel(format: GuidFormat): string {
    return this.formatOptions.find((f) => f.value === format)?.label ?? format;
  }

  downloadFormatted(text: string, format: GuidFormat, prefix: string): void {
    if (!text) return;
    const extMap: Record<GuidFormat, string> = {
      plain: 'txt',
      csv: 'csv',
      sql: 'sql',
      csharp: 'cs',
      json: 'json',
      typescript: 'ts',
      base64: 'txt',
    };
    const ext = extMap[format] ?? 'txt';
    downloadTextFile(text, `${prefix}.${ext}`);
  }

  async copyText(text: string, key: string): Promise<void> {
    if (!text) return;
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copiedKey.set(null);
    this.copyFailedKey.set(null);

    const ok = await copyTextToClipboard(text);

    if (ok) {
      this.copiedKey.set(key);
    } else {
      this.copyFailedKey.set(key);
    }

    let message = ok ? 'Copied' : 'Copy failed';
    if (message === this.lastCopyAnnouncement) {
      message += '\u00A0';
    }
    this.lastCopyAnnouncement = message;
    this.copyAnnouncement.set(message);

    this.copyTimer = setTimeout(() => {
      this.copiedKey.set(null);
      this.copyFailedKey.set(null);
      this.copyAnnouncement.set('');
    }, 2000);
  }

  highlightLanguageFor(format: GuidFormat): HighlightLanguage {
    switch (format) {
      case 'sql':
        return 'sql';
      case 'csharp':
        return 'csharp';
      case 'json':
        return 'json';
      case 'typescript':
        return 'typescript';
      default:
        return 'plaintext';
    }
  }
}
