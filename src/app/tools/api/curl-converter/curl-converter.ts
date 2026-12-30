import { Component, ElementRef, Injector, Input, OnInit, ViewChild, computed, signal } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal, formatBytes } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import {
  CURL_PRESETS,
  TECHNOLOGIES,
  CurlPreset,
  ParsedCurlRequest,
  TechnologyId,
  TechnologyOption,
  convertParsedCurl,
  formatCurlCommand,
  parseCurlCommand
} from '../../../core/engines/curl-engine';

const DEFAULT_CURL_COMMAND = `curl -X GET "https://localhost:5001/api/users?status=active" \\
  -H "Accept: application/json"`;

@Component({
  selector: 'app-curl-converter',
  standalone: true,
  imports: [UpperCasePipe, FormsModule, MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor],
  templateUrl: './curl-converter.html',
  styleUrls: ['./curl-converter.css']
})
export class CurlConverter implements OnInit {
  @Input({ required: true }) instanceId!: string;
  @ViewChild('minimizeInputBtn') minimizeInputBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('expandInputBtn') expandInputBtn?: ElementRef<HTMLButtonElement>;
  private toolState: ToolState | null = null;

  input = signal(DEFAULT_CURL_COMMAND);
  inputCollapsed = signal(false);

  selectedTech = signal<TechnologyId>('csharp');
  selectedType = signal<string>('httpclient');

  result = signal('');
  errorMessage = signal('');
  copied = signal(false);
  parsedRequest = signal<ParsedCurlRequest | null>(null);

  minimizeInput(): void {
    this.inputCollapsed.set(true);
    setTimeout(() => this.expandInputBtn?.nativeElement?.focus(), 0);
  }

  expandInput(): void {
    this.inputCollapsed.set(false);
    setTimeout(() => this.minimizeInputBtn?.nativeElement?.focus(), 0);
  }

  pinnedInputTooltip = computed(() => {
    const raw = this.input();
    if (!raw) return 'Expand cURL command';
    const lines = raw.split('\n').length;
    const bytes = new Blob([raw]).size;
    return `Expand cURL command (${lines} lines · ${formatBytes(bytes)})`;
  });

  private readonly featuredPresetNames = [
    'GET with Bearer Auth',
    'POST JSON Payload',
    'Multipart Form Upload',
  ];

  presets: CurlPreset[] = this.featuredPresetNames
    .map(name => CURL_PRESETS.find(p => p.name === name))
    .filter((p): p is CurlPreset => !!p);
  technologies: TechnologyOption[] = TECHNOLOGIES;

  constructor(private instanceService: InstanceService, private injector: Injector) {}

  availableTypes = computed(() => {
    const found = this.technologies.find(t => t.id === this.selectedTech());
    return found ? found.types : [];
  });

  outputLanguage = computed(() => {
    const types = this.availableTypes();
    const foundType = types.find(t => t.id === this.selectedType());
    return foundType ? foundType.editorLanguage : 'csharp';
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'curl-converter');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
    this.convert();
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: { document: this.input() },
      output: { document: this.result(), errorMessage: this.errorMessage() },
      options: { technology: this.selectedTech(), type: this.selectedType() },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.input.set(
      typeof state.input['document'] === 'string' && state.input['document'].length > 0
        ? state.input['document']
        : DEFAULT_CURL_COMMAND,
    );
    this.selectedTech.set(state.options['technology']);
    this.selectedType.set(state.options['type']);
    this.result.set(state.output['document'] ?? '');
    this.errorMessage.set(state.output['errorMessage'] ?? '');
    this.parsedRequest.set(null);
  }

  onInputChange(val: string): void {
    this.input.set(val);
    this.convert();
  }

  onTechChange(techId: TechnologyId): void {
    this.selectedTech.set(techId);
    const types = this.technologies.find(t => t.id === techId)?.types || [];
    if (!types.some(t => t.id === this.selectedType())) {
      this.selectedType.set(types[0]?.id || '');
    }
    this.convert();
  }

  onTypeChange(typeId: string): void {
    this.selectedType.set(typeId);
    this.convert();
  }

  convert(): void {
    const source = this.input().trim();
    if (!source) {
      this.errorMessage.set('Please enter a cURL command.');
      this.result.set('');
      this.parsedRequest.set(null);
      return;
    }

    try {
      const parsed = parseCurlCommand(source);
      this.parsedRequest.set(parsed);
      this.errorMessage.set('');
      const generated = convertParsedCurl(parsed, this.selectedTech(), this.selectedType());
      this.result.set(generated);
    } catch (err: any) {
      this.errorMessage.set(err.message || 'Invalid cURL syntax. Check flags and quotation marks.');
      this.result.set('');
      this.parsedRequest.set(null);
    }
  }

  formatCurl(): void {
    const source = this.input().trim();
    if (!source) return;

    try {
      const parsed = parseCurlCommand(source);
      const formatted = formatCurlCommand(parsed);
      this.input.set(formatted);
      this.convert();
    } catch (err: any) {
      this.errorMessage.set(err.message || 'Cannot format invalid cURL command.');
    }
  }

  loadPreset(presetName: string): void {
    const found = this.presets.find(p => p.name === presetName);
    if (found) {
      this.input.set(found.curl);
      this.convert();
    }
  }

  copyResult(): void {
    copyWithSignal(this.result(), this.copied);
  }

  clear(): void {
    this.input.set('');
    this.result.set('');
    this.errorMessage.set('');
    this.parsedRequest.set(null);
  }
}
