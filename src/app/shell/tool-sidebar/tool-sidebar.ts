import {
  Component,
  EventEmitter,
  Input,
  Output,
  OnInit,
  OnDestroy,
  signal,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AppDataService } from '../../core/app-data.service';
import {
  ToolGroup,
  TOOL_GROUPS,
  matchesToolSearch,
  ToolDefinition,
  getToolSearchSnippet,
} from '../../core/tool/tool-registry';

@Component({
  selector: 'app-tool-sidebar',
  standalone: true,
  imports: [CommonModule, MatExpansionModule, MatIconModule, MatButtonModule, MatTooltipModule],
  templateUrl: './tool-sidebar.html',
  styleUrls: ['./tool-sidebar.css'],
})
export class ToolSidebar implements OnInit, OnDestroy {
  @Input() searchQuery = '';
  @Input() showSearch = false;
  @Input() hasOpenTools = false;
  @Input() activeToolType?: string;
  @Output() searchQueryChange = new EventEmitter<string>();
  @Output() openTool = new EventEmitter<{ toolType: string; groupId: string }>();
  @Output() closeAll = new EventEmitter<void>();
  @Output() home = new EventEmitter<void>();

  private router = inject(Router, { optional: true });
  private appData = inject(AppDataService);
  private routerSub?: Subscription;
  private currentActiveTool = signal<string | null>(null);
  selectedCategory = signal<string>('all');

  groups: ToolGroup[] = TOOL_GROUPS;
  readonly totalToolsCount = this.groups.reduce((sum, group) => sum + group.tools.length, 0);

  get favoriteTools(): Set<string> {
    return this.appData.favoriteToolsSet();
  }

  constructor() {
    if (this.router?.url) {
      this.syncRouteState(this.router.url);
    }
  }

  ngOnInit(): void {
    if (this.router?.events) {
      this.routerSub = this.router.events
        .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
        .subscribe((event) => {
          this.syncRouteState(event.urlAfterRedirects || event.url);
        });
    }
  }

  ngOnDestroy(): void {
    this.routerSub?.unsubscribe();
  }

  private syncRouteState(url: string): void {
    const cleanUrl = (url || '').split('?')[0].split('#')[0];
    this.currentActiveTool.set(this.getToolTypeFromUrl(cleanUrl));
  }

  private getToolTypeFromUrl(url: string): string | null {
    if (!url) return null;
    const match = url.match(/^\/tools\/([^/]+)/);
    return match ? match[1] : null;
  }

  get filteredGroups(): ToolGroup[] {
    const query = this.searchQuery.trim().toLowerCase();
    const category = this.selectedCategory();
    const baseGroups =
      category === 'all' ? this.groups : this.groups.filter((group) => group.id === category);

    if (!query) {
      if (category !== 'all') {
        return baseGroups;
      }
      const favorites = this.groups
        .flatMap((group) => group.tools)
        .filter((tool) => this.isFavorite(tool.type));
      return favorites.length
        ? [{ id: 'favorites', label: 'Favorites', icon: 'star', tools: favorites }, ...this.groups]
        : this.groups;
    }
    return baseGroups
      .map((group) => ({
        ...group,
        tools: group.tools.filter((tool) => matchesToolSearch(tool, query, group.label)),
      }))
      .filter((group) => group.tools.length > 0);
  }

  onSearchInput(value: string): void {
    this.searchQuery = value;
    this.searchQueryChange.emit(value);
  }

  clearSearch(): void {
    this.onSearchInput('');
  }

  onCategoryChange(categoryId: string): void {
    this.selectedCategory.set(categoryId);
  }

  isToolActive(toolType: string): boolean {
    const active = this.activeToolType ?? this.currentActiveTool();
    return active === toolType;
  }

  isGroupExpanded(group: ToolGroup): boolean {
    if (this.searchQuery.trim() || this.selectedCategory() !== 'all') {
      return true;
    }
    const active = this.activeToolType ?? this.currentActiveTool();
    if (active) {
      return group.tools.some((t) => t.type === active);
    }
    return group.id === 'json';
  }

  getSearchHint(tool: ToolDefinition): string {
    return getToolSearchSnippet(tool, this.searchQuery);
  }

  emit(toolType: string, groupId: string) {
    this.openTool.emit({ toolType, groupId });
  }


  toggleFavorite(toolType: string) {
    this.appData.toggleFavoriteTool(toolType);
  }

  isFavorite(toolType: string) {
    return this.appData.isFavoriteTool(toolType);
  }
}
