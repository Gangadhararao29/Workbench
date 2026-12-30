import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  effect,
  inject,
} from '@angular/core';
import * as monaco from 'monaco-editor';
import { AppDataService } from '../../core/app-data.service';
import { applyMonacoTheme } from '../monaco-theme';
import { configureMonacoWorkers } from '../monaco-workers';

@Component({
  selector: 'app-diff-editor',
  standalone: true,
  template: `
    <div class="diff-editor-container">
      @if (originalTitle || modifiedTitle) {
        <div class="diff-header-bar">
          <div class="diff-header-title original-title">
            <span class="diff-dot diff-dot-orig"></span>
            <span>{{ originalTitle }}</span>
          </div>
          @if (renderSideBySide) {
            <div class="diff-header-title modified-title">
              <span class="diff-dot diff-dot-mod"></span>
              <span>{{ modifiedTitle }}</span>
            </div>
          }
        </div>
      }
      <div #editorHost class="diff-editor"></div>
    </div>
  `,
  styleUrls: ['./diff-editor.css'],
})
export class DiffEditor implements AfterViewInit, OnChanges, OnDestroy {
  @Input() original = '';
  @Input() modified = '';
  @Input() originalTitle = '';
  @Input() modifiedTitle = '';
  @Input() language = 'json';
  @Input() ariaLabel = 'Diff editor';
  @Input() readOnly = false;
  @Input() originalReadOnly = false;
  @Input() renderSideBySide = true;
  @Input() ignoreTrimWhitespace = false;
  @Input() lineNumbers: 'on' | 'off' = 'on';

  @Output() originalChange = new EventEmitter<string>();
  @Output() modifiedChange = new EventEmitter<string>();

  @ViewChild('editorHost', { static: true }) editorHost!: ElementRef<HTMLDivElement>;

  private diffEditor?: monaco.editor.IStandaloneDiffEditor;
  private originalModel?: monaco.editor.ITextModel;
  private modifiedModel?: monaco.editor.ITextModel;
  private originalSub?: monaco.IDisposable;
  private modifiedSub?: monaco.IDisposable;
  private resizeObserver?: ResizeObserver;
  private themeObserver?: MutationObserver;
  private layoutRafId: number | null = null;
  private layoutTimerIds: ReturnType<typeof setTimeout>[] = [];

  private readonly appData = inject(AppDataService, { optional: true });

  private lastPushedOriginal: string | undefined;
  private lastPushedModified: string | undefined;

  constructor() {
    effect(() => {
      const theme = this.appData?.computedTheme();
      if (theme && this.diffEditor) {
        applyMonacoTheme(theme);
      }
    });
  }

  private scheduleLayout() {
    if (this.layoutRafId !== null) {
      cancelAnimationFrame(this.layoutRafId);
    }
    this.layoutRafId = requestAnimationFrame(() => {
      this.layoutRafId = null;
      this.diffEditor?.layout();
    });
  }

  ngAfterViewInit() {
    configureMonacoWorkers();
    const initialTheme = this.appData?.computedTheme();
    if (initialTheme) {
      applyMonacoTheme(initialTheme);
    }

    this.originalModel = monaco.editor.createModel(this.original, this.language);
    this.modifiedModel = monaco.editor.createModel(this.modified, this.language);

    this.diffEditor = monaco.editor.createDiffEditor(this.editorHost.nativeElement, {
      readOnly: this.readOnly,
      originalEditable: !this.originalReadOnly,
      renderSideBySide: this.renderSideBySide,
      ignoreTrimWhitespace: this.ignoreTrimWhitespace,
      maxComputationTime: 2500,
      lineNumbers: this.lineNumbers,
      automaticLayout: true,
      contextmenu: false,
      minimap: { enabled: false },
      stickyScroll: { enabled: typeof Worker !== 'undefined' },
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      fontSize: 13.5,
      lineHeight: 21,
      fontLigatures: false,
      padding: { top: 12, bottom: 12 },
      scrollBeyondLastLine: false,
      theme: initialTheme
        ? initialTheme.monacoThemeName
        : document.body.classList.contains('dark-theme')
          ? 'vs-dark'
          : 'vs',
      ariaLabel: this.ariaLabel,
    });

    this.diffEditor.setModel({
      original: this.originalModel,
      modified: this.modifiedModel,
    });

    this.lastPushedOriginal = this.original;
    this.lastPushedModified = this.modified;

    this.originalSub = this.originalModel.onDidChangeContent(() => {
      const current = this.originalModel?.getValue() ?? '';
      if (current !== this.lastPushedOriginal) {
        this.originalChange.emit(current);
      }
    });

    this.modifiedSub = this.modifiedModel.onDidChangeContent(() => {
      const current = this.modifiedModel?.getValue() ?? '';
      if (current !== this.lastPushedModified) {
        this.modifiedChange.emit(current);
      }
    });

    this.resizeObserver = new ResizeObserver(() => this.scheduleLayout());
    this.resizeObserver.observe(this.editorHost.nativeElement);
    this.scheduleLayout();
    this.layoutTimerIds.push(
      setTimeout(() => this.scheduleLayout(), 50),
      setTimeout(() => this.scheduleLayout(), 150)
    );

    if (!this.appData) {
      // Fallback for isolated component tests without AppDataService
      this.themeObserver = new MutationObserver(() => {
        const isDark = document.body.classList.contains('dark-theme');
        monaco.editor.setTheme(isDark ? 'vs-dark' : 'vs');
      });
      this.themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!this.diffEditor) return;

    if (changes['original'] && this.originalModel) {
      const incoming = changes['original'].currentValue ?? '';
      if (incoming !== this.originalModel.getValue()) {
        this.lastPushedOriginal = incoming;
        this.originalModel.setValue(incoming);
        this.scheduleLayout();
      }
    }

    if (changes['modified'] && this.modifiedModel) {
      const incoming = changes['modified'].currentValue ?? '';
      if (incoming !== this.modifiedModel.getValue()) {
        this.lastPushedModified = incoming;
        this.modifiedModel.setValue(incoming);
        this.scheduleLayout();
      }
    }

    if (changes['language']) {
      if (this.originalModel) {
        monaco.editor.setModelLanguage(this.originalModel, this.language);
      }
      if (this.modifiedModel) {
        monaco.editor.setModelLanguage(this.modifiedModel, this.language);
      }
    }

    if (changes['renderSideBySide'] || changes['ignoreTrimWhitespace']) {
      this.diffEditor.updateOptions({
        renderSideBySide: this.renderSideBySide,
        ignoreTrimWhitespace: this.ignoreTrimWhitespace,
      });
      this.scheduleLayout();
    }

    if (changes['readOnly'] || changes['originalReadOnly'] || changes['lineNumbers']) {
      this.diffEditor.updateOptions({
        readOnly: this.readOnly,
        originalEditable: !this.originalReadOnly,
        lineNumbers: this.lineNumbers,
      });
    }
  }

  ngOnDestroy() {
    for (const timerId of this.layoutTimerIds) {
      clearTimeout(timerId);
    }
    this.layoutTimerIds = [];
    if (this.layoutRafId !== null) {
      cancelAnimationFrame(this.layoutRafId);
      this.layoutRafId = null;
    }
    this.themeObserver?.disconnect();
    this.resizeObserver?.disconnect();
    this.originalSub?.dispose();
    this.modifiedSub?.dispose();
    this.diffEditor?.setModel(null);
    this.diffEditor?.dispose();
    this.originalModel?.dispose();
    this.modifiedModel?.dispose();
  }
}
