import { Component, Input, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { copyWithKeySignal, copyWithSignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState } from '../../../core/tool/tool-state';
import {
  LARGE_JSON_WORKER_THRESHOLD,
  formatJson,
  formatJsonAsync,
  locateJsonError,
  safeJsonParse,
} from '../../../core/engines/json-engine';

export interface JsonTreeNode {
  key: string;
  path: string;
  type: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';
  preview: string;
  childCount: number;
  depth: number;
  value: unknown;
}

@Component({
  selector: 'app-json-formatter',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor],
  templateUrl: './json-formatter.html',
  styleUrls: ['./json-formatter.css'],
})
export class JsonFormatter implements OnInit, OnDestroy {
  @Input({ required: true }) instanceId!: string;

  private toolState = signal<ToolState | null>(null);
  private destroyed = false;
  private transformSeq = 0;
  input = computed(() => this.toolState()?.state().input['document'] ?? '');
  result = computed(() => this.toolState()?.state().output['document'] ?? '');
  viewMode = signal<'raw' | 'tree'>('raw');
  isProcessing = signal(false);
  copied = signal(false);
  copiedPath = signal<string | null>(null);
  expandedPaths = signal<Set<string>>(new Set(['$']));
  status = signal('');

  parsedTreeRoot = computed(() => {
    if (this.viewMode() !== 'tree') return null;
    const text = this.result() || this.input();
    if (!text.trim()) return null;
    const parsed = safeJsonParse(text);
    return parsed.valid ? parsed.data : null;
  });

  visibleTreeNodes = computed<JsonTreeNode[]>(() => {
    const root = this.parsedTreeRoot();
    if (root === null || root === undefined) return [];
    const nodes: JsonTreeNode[] = [];
    const expanded = this.expandedPaths();
    const MAX_RENDERED_NODES = 800;

    const visit = (val: unknown, key: string, path: string, depth: number) => {
      if (nodes.length >= MAX_RENDERED_NODES) return;
      const isArr = Array.isArray(val);
      const isObj = val !== null && typeof val === 'object' && !isArr;
      const type: JsonTreeNode['type'] = isArr
        ? 'array'
        : isObj
          ? 'object'
          : val === null
            ? 'null'
            : (typeof val as 'string' | 'number' | 'boolean');

      const childEntries: Array<[string, unknown]> = isArr
        ? (val as unknown[]).map((v, idx) => [`[${idx}]`, v])
        : isObj
          ? Object.entries(val as Record<string, unknown>)
          : [];

      const preview = isArr
        ? `Array(${childEntries.length})`
        : isObj
          ? `{${childEntries.length} keys}`
          : JSON.stringify(val);

      nodes.push({
        key,
        path,
        type,
        preview,
        childCount: childEntries.length,
        depth,
        value: val,
      });

      if ((isArr || isObj) && expanded.has(path)) {
        for (const [childKey, childVal] of childEntries) {
          const childPath = isArr
            ? `${path}${childKey}`
            : /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(childKey)
              ? `${path}.${childKey}`
              : `${path}['${childKey}']`;
          visit(childVal, childKey, childPath, depth + 1);
        }
      }
    };

    visit(root, '$', '$', 0);
    return nodes;
  });

  constructor(private instanceService: InstanceService) {}

  ngOnInit(): void {
    this.toolState.set(new ToolState(this.instanceService, this.instanceId));
    this.format();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.transformSeq++;
  }

  onInputChange(value: string): void {
    this.toolState()?.updateInput({ document: value });
  }

  clear(): void {
    this.onInputChange('');
    this.toolState()?.updateOutput({ document: '' });
    this.status.set('');
  }

  options = computed(() => this.toolState()?.state().options ?? {});

  copyResult(): void {
    copyWithSignal(this.result(), this.copied, 1500);
  }

  copyNodePath(path: string): void {
    copyWithKeySignal(path, path, this.copiedPath, 1200);
  }

  toggleNode(path: string): void {
    this.expandedPaths.update((set) => {
      const next = new Set(set);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  expandAllTopLevel(): void {
    const root = this.parsedTreeRoot();
    const next = new Set<string>(['$']);
    if (Array.isArray(root)) {
      root.slice(0, 50).forEach((_, i) => next.add(`$[${i}]`));
    } else if (root && typeof root === 'object') {
      Object.keys(root as Record<string, unknown>)
        .slice(0, 50)
        .forEach((k) => {
          next.add(/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? `$.${k}` : `$['${k}']`);
        });
    }
    this.expandedPaths.set(next);
  }

  collapseAll(): void {
    this.expandedPaths.set(new Set(['$']));
  }

  format(): void {
    this.transform(false);
  }

  minify(): void {
    this.transform(true);
  }

  validate(): void {
    const err = locateJsonError(this.input());
    if (!err) {
      this.status.set('Valid JSON');
      this.toolState()?.updateOutput({ document: '' });
    } else {
      this.status.set(`Invalid JSON: ${err.message}`);
    }
  }

  private transform(compact: boolean): void {
    const raw = this.input();
    const indentOpt = this.options()['indent'];
    const indent = indentOpt === '4 spaces' ? 4 : indentOpt === 'Tab' ? '\t' : 2;
    const sortKeys = Boolean(this.options()['sortKeys']);
    const seq = ++this.transformSeq;

    if (raw.length >= LARGE_JSON_WORKER_THRESHOLD && typeof Worker !== 'undefined') {
      this.isProcessing.set(true);
      this.status.set('Processing large JSON in background worker...');
      void formatJsonAsync(raw, { indent, sortKeys, compact })
        .then((formatted) => {
          if (this.destroyed || seq !== this.transformSeq) return;
          this.toolState()?.updateOutput({ document: formatted });
          this.status.set('');
        })
        .catch(() => {
          if (this.destroyed || seq !== this.transformSeq) return;
          const err = locateJsonError(raw);
          this.status.set(`Invalid JSON: ${err?.message ?? 'Parse error'}`);
          this.toolState()?.updateOutput({ document: '' });
        })
        .finally(() => {
          if (!this.destroyed && seq === this.transformSeq) {
            this.isProcessing.set(false);
          }
        });
      return;
    }

    try {
      this.toolState()?.updateOutput({
        document: formatJson(raw, { indent, sortKeys, compact }),
      });
      this.status.set('');
    } catch {
      const err = locateJsonError(raw);
      this.status.set(`Invalid JSON: ${err?.message ?? 'Invalid JSON syntax'}`);
      this.toolState()?.updateOutput({ document: '' });
    }
  }
}
