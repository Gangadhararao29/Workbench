import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { AppDataService } from '../../core/app-data.service';
import {
  TOOL_GROUPS,
  findToolDefinition,
  getToolSearchSnippet,
  matchesToolSearch,
} from '../../core/tool/tool-registry';
import { formatShortcutParts, isMacPlatform } from '../keyboard-shortcuts';

export interface PaletteItem {
  id: string;
  section: 'Favorites' | 'Recent' | 'Tools' | 'Actions';
  label: string;
  description: string;
  icon: string;
  meta?: string;
  shortcut?: string[];
  execute: () => void;
}

@Component({
  selector: 'app-command-palette',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  templateUrl: './command-palette.html',
  styleUrls: ['./command-palette.css'],
})
export class CommandPalette implements OnChanges {
  @Input() open = false;
  @Output() closed = new EventEmitter<void>();
  @Output() openToolRequested = new EventEmitter<{ toolType: string; groupId: string }>();
  @Output() goHomeRequested = new EventEmitter<void>();
  @Output() toggleSidebarRequested = new EventEmitter<void>();
  @Output() toggleOptionsRequested = new EventEmitter<void>();
  @Output() toggleThemeRequested = new EventEmitter<void>();
  @Output() openShortcutsRequested = new EventEmitter<void>();

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  private readonly appData = inject(AppDataService);
  private previousFocus: HTMLElement | null = null;

  readonly query = signal('');
  readonly activeIndex = signal(0);
  readonly isMac = isMacPlatform();

  readonly allToolsFlat = TOOL_GROUPS.flatMap((group) =>
    group.tools.map((tool) => ({ tool, group })),
  );

  readonly items = computed<PaletteItem[]>(() => {
    const q = this.query().trim().toLowerCase();
    const results: PaletteItem[] = [];
    const seenToolTypes = new Set<string>();

    // Favorites
    const favorites = this.appData.favoriteTools();
    for (const toolType of favorites) {
      const def = findToolDefinition(toolType);
      if (!def) continue;
      if (q && !matchesToolSearch(def.tool, q, def.group.label)) continue;
      seenToolTypes.add(toolType);
      results.push({
        id: `fav-${toolType}`,
        section: 'Favorites',
        label: def.tool.label,
        description: q ? getToolSearchSnippet(def.tool, q) : def.tool.description,
        icon: def.group.icon,
        meta: def.group.label,
        execute: () => this.selectTool(def.tool.type, def.group.id),
      });
    }

    // Recently used
    const recents = this.appData.recentTools();
    for (const toolType of recents) {
      if (seenToolTypes.has(toolType)) continue;
      const def = findToolDefinition(toolType);
      if (!def) continue;
      if (q && !matchesToolSearch(def.tool, q, def.group.label)) continue;
      seenToolTypes.add(toolType);
      results.push({
        id: `recent-${toolType}`,
        section: 'Recent',
        label: def.tool.label,
        description: q ? getToolSearchSnippet(def.tool, q) : def.tool.description,
        icon: 'history',
        meta: def.group.label,
        execute: () => this.selectTool(def.tool.type, def.group.id),
      });
    }

    // All tools
    for (const { tool, group } of this.allToolsFlat) {
      if (seenToolTypes.has(tool.type)) continue;
      if (q && !matchesToolSearch(tool, q, group.label)) continue;
      results.push({
        id: `tool-${tool.type}`,
        section: 'Tools',
        label: tool.label,
        description: q ? getToolSearchSnippet(tool, q) : tool.description,
        icon: group.icon,
        meta: group.label,
        execute: () => this.selectTool(tool.type, group.id),
      });
    }

    // Quick workspace actions
    const actions: PaletteItem[] = [
      {
        id: 'action-home',
        section: 'Actions',
        label: 'Go to Home',
        description: 'Return to the Workbench catalog overview',
        icon: 'home',
        shortcut: formatShortcutParts('goHome', this.isMac),
        execute: () => {
          this.close();
          this.goHomeRequested.emit();
        },
      },
      {
        id: 'action-theme',
        section: 'Actions',
        label: this.appData.isDark() ? 'Switch to light mode' : 'Switch to dark mode',
        description: 'Toggle color appearance across UI and editors',
        icon: this.appData.isDark() ? 'light_mode' : 'dark_mode',
        shortcut: formatShortcutParts('toggleTheme', this.isMac),
        execute: () => {
          this.toggleThemeRequested.emit();
          this.close();
        },
      },
      {
        id: 'action-sidebar',
        section: 'Actions',
        label: 'Toggle tools sidebar',
        description: 'Show or hide the left catalog panel',
        icon: 'dock_to_right',
        shortcut: formatShortcutParts('toggleSidebar', this.isMac),
        execute: () => {
          this.toggleSidebarRequested.emit();
          this.close();
        },
      },
      {
        id: 'action-options',
        section: 'Actions',
        label: 'Toggle options panel',
        description: 'Show or hide the right settings drawer',
        icon: 'dock_to_left',
        shortcut: formatShortcutParts('toggleOptions', this.isMac),
        execute: () => {
          this.toggleOptionsRequested.emit();
          this.close();
        },
      },
      {
        id: 'action-shortcuts',
        section: 'Actions',
        label: 'Keyboard shortcuts',
        description: 'View all global keyboard shortcuts',
        icon: 'keyboard',
        shortcut: formatShortcutParts('showShortcuts', this.isMac),
        execute: () => {
          this.close();
          this.openShortcutsRequested.emit();
        },
      },
    ];

    for (const action of actions) {
      if (
        !q ||
        action.label.toLowerCase().includes(q) ||
        action.description.toLowerCase().includes(q)
      ) {
        results.push(action);
      }
    }

    return results;
  });

  readonly sections = computed(() => {
    const grouped: { title: PaletteItem['section']; items: { item: PaletteItem; flatIndex: number }[] }[] = [];
    const indexMap = new Map<PaletteItem['section'], number>();

    this.items().forEach((item, flatIndex) => {
      let groupIdx = indexMap.get(item.section);
      if (groupIdx === undefined) {
        groupIdx = grouped.length;
        indexMap.set(item.section, groupIdx);
        grouped.push({ title: item.section, items: [] });
      }
      grouped[groupIdx].items.push({ item, flatIndex });
    });

    return grouped;
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open']) {
      if (this.open) {
        this.previousFocus =
          typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
        this.query.set('');
        this.activeIndex.set(0);
        setTimeout(() => this.searchInput?.nativeElement?.focus(), 0);
      } else if (this.previousFocus && typeof this.previousFocus.focus === 'function') {
        const el = this.previousFocus;
        this.previousFocus = null;
        setTimeout(() => el.focus(), 0);
      }
    }
  }

  onQueryInput(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
  }

  clearQuery(): void {
    this.query.set('');
    this.activeIndex.set(0);
    this.searchInput?.nativeElement?.focus();
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.open) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }

    if (
      event.key === '?' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      this.query().length === 0
    ) {
      event.preventDefault();
      this.close();
      this.openShortcutsRequested.emit();
      return;
    }

    const total = this.items().length;
    if (total === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = (this.activeIndex() + 1) % total;
      this.activeIndex.set(next);
      this.scrollActiveIntoView(next);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = (this.activeIndex() - 1 + total) % total;
      this.activeIndex.set(prev);
      this.scrollActiveIntoView(prev);
    } else if (event.key === 'Enter') {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        target !== this.searchInput?.nativeElement &&
        target.closest('button, a, [role="button"]')
      ) {
        return;
      }
      event.preventDefault();
      const current = this.items()[this.activeIndex()];
      current?.execute();
    }
  }

  private scrollActiveIntoView(index: number): void {
    setTimeout(() => {
      const el = document.getElementById(`wb-palette-item-${index}`);
      el?.scrollIntoView?.({ block: 'nearest' });
    }, 0);
  }

  selectTool(toolType: string, groupId: string): void {
    this.close();
    this.openToolRequested.emit({ toolType, groupId });
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  close(): void {
    this.closed.emit();
  }
}
