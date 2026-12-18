import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithSignal, formatBytes } from '../../../shared/browser-utils';
import { formatXml, validateXml } from '../../../core/engines/xml-formatter-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

const SAMPLE_XML = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<catalog>',
  '  <book id="101" category="software">',
  '    <title>Clean Code</title>',
  '    <author>Robert C. Martin</author>',
  '    <price currency="USD">34.99</price>',
  '  </book>',
  '  <book id="102" category="architecture">',
  '    <title>Designing Data-Intensive Applications</title>',
  '    <author>Martin Kleppmann</author>',
  '    <price currency="USD">42.50</price>',
  '  </book>',
  '</catalog>',
].join('\n');

@Component({
  selector: 'app-xml-formatter',
  standalone: true,
  imports: [FormsModule, MatIconModule, MatTooltipModule, CodeEditor],
  templateUrl: './xml-formatter.html',
  styleUrls: ['./xml-formatter.css'],
})
export class XmlFormatter implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  xmlInput = signal('');
  indent = signal(2);
  compact = signal(false);
  copied = signal(false);

  validation = computed(() => validateXml(this.xmlInput()));
  errorMessage = computed(() => {
    if (!this.xmlInput().trim()) return '';
    const res = this.validation();
    return res.valid ? '' : (res.error ?? 'Invalid XML.');
  });
  formatted = computed(() => {
    if (!this.xmlInput().trim()) return '';
    try {
      return formatXml(this.xmlInput(), { indent: this.indent(), compact: this.compact() });
    } catch {
      return '';
    }
  });

  stats = computed(() => {
    const inText = this.xmlInput();
    const outText = this.formatted();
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
    };
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'xml-formatter');
    this.toolState.connect(
      () => this.readState(),
      (s) => this.restoreState(s),
      this.injector,
    );
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { xmlInput: this.xmlInput() },
      output: {},
      options: { indent: this.indent(), compact: this.compact() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.xmlInput.set(s.input['xmlInput'] ?? '');
    this.indent.set(s.options['indent'] ?? 2);
    this.compact.set(Boolean(s.options['compact']));
  }

  onInputChange(val: string): void {
    this.xmlInput.set(val);
  }

  setIndent(spaces: number): void {
    this.indent.set(spaces);
    this.compact.set(false);
  }

  beautify(): void {
    this.compact.set(false);
  }

  minify(): void {
    this.compact.set(true);
  }

  loadExample(): void {
    this.xmlInput.set(SAMPLE_XML);
  }

  clear(): void {
    this.xmlInput.set('');
  }

  copyOutput(): void {
    copyWithSignal(this.formatted(), this.copied, 1500);
  }

  formatBytes(bytes: number): string {
    return formatBytes(bytes);
  }
}
