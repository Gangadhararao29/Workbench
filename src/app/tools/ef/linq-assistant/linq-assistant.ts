import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { copyWithKeySignal, copyWithSignal } from '../../../shared/browser-utils';
import {
  COMMON_LINQ_PATTERNS,
  translateSqlToLinq,
} from '../../../core/engines/sql-to-linq-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

@Component({
  selector: 'app-linq-assistant',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, CodeEditor, BrowserLimitationBanner],
  templateUrl: './linq-assistant.html',
  styleUrls: ['./linq-assistant.css'],
})
export class LinqAssistant implements OnInit {
  @Input({ required: true }) instanceId!: string;

  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  activeTab = signal<'translate' | 'patterns'>('translate');
  sqlInput = signal('');
  contextVar = signal('dbContext');
  copied = signal(false);
  copiedPatternId = signal<string | null>(null);

  readonly patterns = COMMON_LINQ_PATTERNS;

  translation = computed(() => translateSqlToLinq(this.sqlInput(), this.contextVar() || 'dbContext'));

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'linq-assistant');
    this.toolState.connect(
      () => this.readState(),
      (s) => this.restoreState(s),
      this.injector,
    );
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { sqlInput: this.sqlInput(), contextVar: this.contextVar() },
      output: {},
      options: { activeTab: this.activeTab() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.sqlInput.set(s.input['sqlInput'] ?? '');
    this.contextVar.set(s.input['contextVar'] ?? 'dbContext');
    this.activeTab.set(s.options['activeTab'] ?? 'translate');
  }

  copyLinq(): void {
    copyWithSignal(this.translation().linqCode, this.copied, 1500);
  }

  copyPattern(id: string, code: string): void {
    copyWithKeySignal(code, id, this.copiedPatternId, 1500);
  }
}

