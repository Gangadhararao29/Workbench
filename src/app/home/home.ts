import { Component, signal, computed, inject, ElementRef, viewChildren } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import {
  TOOL_GROUPS,
  findToolDefinition,
  matchesToolSearch,
  type ToolDefinition,
} from '../core/tool/tool-registry';
import { ChangelogComponent } from './changelog/changelog';
import { FeedbackComponent } from './feedback/feedback';
import { InstanceService, type ToolInstance } from '../core/tool/tool-instance';
import { AppDataService } from '../core/app-data.service';

export type HomeTab = 'tools' | 'history' | 'changelog' | 'feedback';

const HOME_TAB_ORDER: readonly HomeTab[] = ['tools', 'history', 'changelog', 'feedback'];

export interface RecentToolItem {
  tool: ToolDefinition;
  groupLabel: string;
  groupIcon: string;
}

export interface HistoryTabItem {
  tab: ToolInstance;
  toolName: string;
  categoryLabel: string;
  categoryIcon: string;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    MatIconModule,
    MatButtonModule,
    ChangelogComponent,
    FeedbackComponent,
  ],
  templateUrl: './home.html',
  styleUrls: ['./home.css'],
})
export class Home {
  private instanceService = inject(InstanceService);
  private appData = inject(AppDataService);
  private router = inject(Router);
  private tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabBtn');

  readonly toolGroups = TOOL_GROUPS;
  readonly totalToolsCount = TOOL_GROUPS.reduce((sum, g) => sum + g.tools.length, 0);
  readonly version = '26.12';
  activeHomeTab = signal<HomeTab>('tools');

  searchQuery = this.instanceService.searchQuery;

  filteredToolGroups = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) return this.toolGroups;
    return this.toolGroups
      .map((group) => ({
        ...group,
        tools: group.tools.filter((tool) => matchesToolSearch(tool, query, group.label)),
      }))
      .filter((group) => group.tools.length > 0);
  });

  readonly openTabs = this.instanceService.instances;
  readonly archivedTabs = this.appData.archivedTabs;

  readonly openTabItems = computed<HistoryTabItem[]>(() =>
    [...this.openTabs()]
      .reverse()
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
      .map((tab) => this.toHistoryTabItem(tab)),
  );

  readonly archivedTabItems = computed<HistoryTabItem[]>(() =>
    this.archivedTabs().map((tab) => this.toHistoryTabItem(tab)),
  );

  recentTools = computed<RecentToolItem[]>(() => {
    const openToolTypes = new Set(this.openTabs().map((tab) => tab.toolType));
    const seen = new Set<string>();
    const items: RecentToolItem[] = [];

    for (const toolType of this.appData.recentTools()) {
      if (openToolTypes.has(toolType) || seen.has(toolType)) continue;
      const def = findToolDefinition(toolType);
      if (!def) continue;
      seen.add(toolType);
      items.push({
        tool: def.tool,
        groupLabel: def.group.label,
        groupIcon: def.group.icon,
      });
    }

    return items.slice(0, 8);
  });

  readonly historyCount = computed(
    () => this.openTabs().length + this.archivedTabs().length,
  );

  readonly hasAnyHistory = computed(
    () =>
      this.openTabs().length > 0 ||
      this.recentTools().length > 0 ||
      this.archivedTabs().length > 0,
  );

  openTool(toolType: string): void {
    this.appData.recordRecentTool(toolType);
    this.router.navigate(['/tools', toolType]);
  }

  openTabInstance(tab: ToolInstance): void {
    this.instanceService.select(tab.id);
    this.appData.recordRecentTool(tab.toolType);
    this.router.navigate(['/tools', tab.toolType]);
  }

  reopenClosedTab(id: string): void {
    const reopened = this.appData.reopenClosedTab(id);
    if (reopened) {
      this.appData.recordRecentTool(reopened.toolType);
    }
  }

  removeClosedTab(id: string): void {
    this.appData.deleteClosedTab(id);
  }

  clearClosedTabs(): void {
    this.appData.clearRecentlyClosedTabs();
  }

  private toHistoryTabItem(tab: ToolInstance): HistoryTabItem {
    const def = findToolDefinition(tab.toolType);
    return {
      tab,
      toolName: def?.tool.label ?? tab.label,
      categoryLabel: def?.group.label ?? 'Tool',
      categoryIcon: def?.group.icon ?? 'apps',
    };
  }

  toolCategoryLabel(toolType: string): string {
    return findToolDefinition(toolType)?.group.label ?? 'Tool';
  }

  toolCategoryIcon(toolType: string): string {
    return findToolDefinition(toolType)?.group.icon ?? 'apps';
  }

  formatClosedTime(closedAt?: number): string {
    return this.formatRelativeTime(closedAt, 'Closed');
  }

  formatRelativeTime(timestamp?: number, fallback = ''): string {
    if (!timestamp) return fallback;
    const diffMs = Math.max(0, Date.now() - timestamp);
    if (diffMs < 60_000) return 'Just now';
    const mins = Math.floor(diffMs / 60_000);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }

  onTabKeydown(event: KeyboardEvent, currentTab: HomeTab): void {
    const currentIndex = HOME_TAB_ORDER.indexOf(currentTab);
    if (currentIndex === -1) return;

    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % HOME_TAB_ORDER.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + HOME_TAB_ORDER.length) % HOME_TAB_ORDER.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = HOME_TAB_ORDER.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();

    const nextTab = HOME_TAB_ORDER[nextIndex];
    this.activeHomeTab.set(nextTab);
    const btn = this.tabButtons()[nextIndex]?.nativeElement;
    btn?.focus();
    btn?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  clearSearch(): void {
    this.searchQuery.set('');
  }
}
