import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  Output,
  computed,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../code-editor/code-editor';
import { copyWithSignal } from '../browser-utils';

export interface GeneratedFileItem {
  fileName: string;
  folder?: string;
  path?: string;
  language?: string;
  content: string;
}

export interface FileTreeRow {
  type: 'folder' | 'file';
  key: string;
  name: string;
  path: string;
  depth: number;
  expanded?: boolean;
  file?: GeneratedFileItem;
}

interface FolderNode {
  name: string;
  path: string;
  children: Map<string, FolderNode>;
  files: GeneratedFileItem[];
}

/** Build flat indented tree rows from generated files and collapsed folder state. */
export function buildFileTreeRows(
  files: GeneratedFileItem[],
  collapsedFolders: ReadonlySet<string>,
): FileTreeRow[] {
  const root: FolderNode = { name: '', path: '', children: new Map(), files: [] };

  for (const file of files) {
    const segments = (file.folder || '').split('/').filter(Boolean);
    let cursor = root;
    let currentPath = '';
    for (const seg of segments) {
      currentPath = currentPath ? `${currentPath}/${seg}` : seg;
      let child = cursor.children.get(seg);
      if (!child) {
        child = { name: seg, path: currentPath, children: new Map(), files: [] };
        cursor.children.set(seg, child);
      }
      cursor = child;
    }
    cursor.files.push(file);
  }

  const rows: FileTreeRow[] = [];

  const visit = (node: FolderNode, depth: number) => {
    for (const child of node.children.values()) {
      const expanded = !collapsedFolders.has(child.path);
      rows.push({
        type: 'folder',
        key: `dir:${child.path}`,
        name: child.name,
        path: child.path,
        depth,
        expanded,
      });
      if (expanded) {
        visit(child, depth + 1);
      }
    }
    for (const file of node.files) {
      const fileKey = file.path || file.fileName;
      rows.push({
        type: 'file',
        key: `file:${fileKey}`,
        name: file.fileName,
        path: fileKey,
        depth,
        file,
      });
    }
  };

  visit(root, 0);
  return rows;
}

/** Join generated files into a single clipboard-friendly bundle with path headers. */
export function formatFilesBundle(
  files: GeneratedFileItem[],
  emptyMessage = 'No generated files available.',
): string {
  if (!files.length) {
    return emptyMessage;
  }
  return files
    .map(
      (f) =>
        `// ==========================================\n// ${f.path || f.fileName}\n// ==========================================\n${f.content}`,
    )
    .join('\n\n');
}

@Component({
  selector: 'app-generated-files-explorer',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule, CodeEditor],
  templateUrl: './generated-files-explorer.html',
  styleUrls: ['./generated-files-explorer.css'],
})
export class GeneratedFilesExplorer {
  private readonly filesSignal = signal<GeneratedFileItem[]>([]);
  private readonly selectedPathSignal = signal<string>('');
  private readonly internalCollapsed = signal<Set<string>>(new Set());

  @Input({ required: true })
  set files(value: GeneratedFileItem[]) {
    this.filesSignal.set(value ?? []);
  }
  get files(): GeneratedFileItem[] {
    return this.filesSignal();
  }

  @Input()
  set selectedFilePath(value: string) {
    this.selectedPathSignal.set(value ?? '');
  }
  get selectedFilePath(): string {
    return this.selectedPathSignal();
  }

  @Input()
  set collapsedFolders(value: Set<string> | null | undefined) {
    if (value) {
      this.internalCollapsed.set(value);
    }
  }

  @Input() emptySidebarText = 'Enable at least one artifact above.';
  @Input() emptyEditorText = 'Select an artifact to preview generated code.';
  @Input() defaultLanguage = 'typescript';
  @Input() wordWrap: 'on' | 'off' = 'off';

  @Output() selectedFilePathChange = new EventEmitter<string>();
  @Output() collapsedFoldersChange = new EventEmitter<Set<string>>();

  readonly copiedFile = signal(false);

  readonly treeRows = computed(() =>
    buildFileTreeRows(this.filesSignal(), this.internalCollapsed()),
  );

  readonly activeFile = computed<GeneratedFileItem | null>(() => {
    const all = this.filesSignal();
    if (all.length === 0) return null;
    const selected = this.selectedPathSignal();
    return all.find((f) => (f.path || f.fileName) === selected) ?? all[0];
  });

  readonly activeLanguage = computed(() => {
    const file = this.activeFile();
    if (!file) return this.defaultLanguage;
    if (file.language) return file.language;
    const name = file.fileName.toLowerCase();
    if (name.endsWith('.vue') || name.endsWith('.html')) return 'html';
    if (name.endsWith('.json')) return 'json';
    if (name.endsWith('.cs')) return 'csharp';
    if (name.startsWith('.env')) return 'plaintext';
    return this.defaultLanguage;
  });

  selectFile(file: GeneratedFileItem): void {
    const key = file.path || file.fileName;
    this.selectedPathSignal.set(key);
    this.selectedFilePathChange.emit(key);
  }

  toggleFolder(folderPath: string): void {
    const next = new Set(this.internalCollapsed());
    if (next.has(folderPath)) {
      next.delete(folderPath);
    } else {
      next.add(folderPath);
    }
    this.internalCollapsed.set(next);
    this.collapsedFoldersChange.emit(next);
  }

  collapseAllFolders(): void {
    const allDirs = this.treeRows()
      .filter((r) => r.type === 'folder')
      .map((r) => r.path);
    const next = new Set(allDirs);
    this.internalCollapsed.set(next);
    this.collapsedFoldersChange.emit(next);
  }

  expandAllFolders(): void {
    const next = new Set<string>();
    this.internalCollapsed.set(next);
    this.collapsedFoldersChange.emit(next);
  }

  fileIcon(file: GeneratedFileItem): string {
    const name = file.fileName.toLowerCase();
    if (name.includes('.spec.') || name.includes('.test.')) return 'fact_check';
    if (name.endsWith('.vue') || name.endsWith('.html')) return 'web';
    if (name.endsWith('.json')) return 'data_object';
    if (name.startsWith('.env') || name.includes('environment') || name.includes('config')) {
      return 'settings';
    }
    if (file.language === 'typescript' || name.endsWith('.ts') || name.endsWith('.tsx')) {
      return 'javascript';
    }
    return 'description';
  }

  copyCurrentFile(): void {
    const file = this.activeFile();
    if (!file) return;
    copyWithSignal(file.content, this.copiedFile, 1500);
  }

}
