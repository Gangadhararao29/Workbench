import {
  Component,
  ElementRef,
  HostListener,
  Injector,
  Input,
  OnInit,
  QueryList,
  ViewChild,
  ViewChildren,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { HighlightedCode } from '../../../shared/highlighted-code/highlighted-code';
import { copyWithKeySignal, copyWithSignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import {
  TERMINAL_CATEGORIES,
  TERMINAL_CATEGORY_LABELS,
  TERMINAL_COMMANDS,
  formatCommandTemplate,
  matchesCommandSearch,
  type CommandTemplate,
  type TerminalCategoryFilter,
} from '../../../core/references/terminal-commands';

const VALID_CATEGORIES = new Set<TerminalCategoryFilter>([
  'all',
  ...TERMINAL_CATEGORIES.map((c) => c.id),
]);

@Component({
  selector: 'app-terminal-tool',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatIconModule, MatTooltipModule, BrowserLimitationBanner, HighlightedCode],
  templateUrl: './terminal.html',
  styleUrls: ['./terminal.css'],
})
export class TerminalTool implements OnInit {
  @Input({ required: true }) instanceId!: string;

  @ViewChild('searchInput') private searchInputRef?: ElementRef<HTMLInputElement>;
  @ViewChildren('categoryTabBtn') private categoryTabBtns?: QueryList<ElementRef<HTMLButtonElement>>;

  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  readonly categories = TERMINAL_CATEGORIES;
  readonly categoryLabels = TERMINAL_CATEGORY_LABELS;
  readonly allCommands = TERMINAL_COMMANDS;

  activeCategory = signal<TerminalCategoryFilter>('git');
  searchQuery = signal('');
  activeLevel = signal<'all' | 'basic' | 'advanced'>('all');
  favoritesOnly = signal(false);
  favorites = signal<Set<string>>(new Set());
  selectedCommand = signal<CommandTemplate | null>(null);

  // Custom values for command parameters
  paramValues = signal<Record<string, string>>({});
  copied = signal(false);
  copiedInlineKey = signal<string | null>(null);
  liveAnnouncement = signal('');

  private readonly levelAndFavFiltered = computed(() => {
    const levelFilter = this.activeLevel();
    const onlyFavs = this.favoritesOnly();
    const favs = this.favorites();

    return this.allCommands.filter((cmd) => {
      if (levelFilter !== 'all' && cmd.level !== levelFilter) return false;
      if (onlyFavs && !favs.has(cmd.id)) return false;
      return true;
    });
  });

  // Match counts per category (respects current search query, level, and favorites filter)
  categoryCounts = computed<Record<TerminalCategoryFilter, number>>(() => {
    const counts: Record<TerminalCategoryFilter, number> = {
      all: 0,
      git: 0,
      docker: 0,
      k8s: 0,
      dotnet: 0,
      npm: 0,
      angular: 0,
      sql: 0,
      shell: 0,
    };
    const query = this.searchQuery();
    for (const cmd of this.levelAndFavFiltered()) {
      if (matchesCommandSearch(cmd, query) > 0) {
        counts.all += 1;
        counts[cmd.category] += 1;
      }
    }
    return counts;
  });

  // Filtered commands for the active category, sorted by search relevance when searching
  filteredCommands = computed(() => {
    const category = this.activeCategory();
    const query = this.searchQuery().trim();
    const base = this.levelAndFavFiltered().filter(
      (cmd) => category === 'all' || cmd.category === category,
    );

    if (!query) return base;

    return base
      .map((cmd) => ({ cmd, score: matchesCommandSearch(cmd, query) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.cmd);
  });

  // Count of matches in other categories when user is searching inside a single category
  otherCategoryMatchCount = computed(() => {
    const cat = this.activeCategory();
    if (cat === 'all' || !this.searchQuery().trim()) return 0;
    const counts = this.categoryCounts();
    return Math.max(0, counts.all - counts[cat]);
  });

  // Re-evaluate the parsed command code snippet dynamically
  generatedCommand = computed(() => {
    const cmd = this.selectedCommand();
    if (!cmd) return '';
    return formatCommandTemplate(cmd, this.paramValues());
  });

  hasCustomParams = computed(() => {
    const cmd = this.selectedCommand();
    if (!cmd || cmd.params.length === 0) return false;
    const vals = this.paramValues();
    return cmd.params.some((p) => (vals[p.key] ?? p.default) !== p.default);
  });

  constructor() {
    // Keep selection valid as filters/search change: re-select a default
    // whenever the current selection falls outside the filtered list.
    effect(() => {
      const list = this.filteredCommands();
      const current = this.selectedCommand();
      const stillVisible = !!current && list.some((c) => c.id === current.id);

      if (list.length > 0 && !stillVisible) {
        this.selectCommand(list[0]);
      } else if (list.length === 0 && current) {
        this.selectedCommand.set(null);
      }
    });
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    event.preventDefault();
    this.searchInputRef?.nativeElement.focus();
  }

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'terminal');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
  }

  selectCommand(cmd: CommandTemplate): void {
    this.selectedCommand.set(cmd);
    const initialVals: Record<string, string> = {};
    for (const p of cmd.params) {
      initialVals[p.key] = p.default;
    }
    this.paramValues.set(initialVals);
  }

  updateParam(key: string, value: string): void {
    this.paramValues.update((prev) => ({ ...prev, [key]: value }));
  }

  resetParams(): void {
    const cmd = this.selectedCommand();
    if (!cmd) return;
    const defaults: Record<string, string> = {};
    for (const p of cmd.params) {
      defaults[p.key] = p.default;
    }
    this.paramValues.set(defaults);
  }

  setCategory(cat: TerminalCategoryFilter, preserveSearch = true): void {
    this.activeCategory.set(cat);
    if (!preserveSearch) {
      this.searchQuery.set('');
    }
    this.selectedCommand.set(null);
  }

  onTabKeydown(event: KeyboardEvent, index: number): void {
    const tabOrder: TerminalCategoryFilter[] = ['all', ...this.categories.map((c) => c.id)];
    let nextIndex = -1;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % tabOrder.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + tabOrder.length) % tabOrder.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabOrder.length - 1;
    }
    if (nextIndex < 0) return;

    event.preventDefault();
    const nextCat = tabOrder[nextIndex];
    this.setCategory(nextCat);
    const btn = this.categoryTabBtns?.get(nextIndex)?.nativeElement;
    if (btn) {
      btn.focus();
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  setLevel(level: 'all' | 'basic' | 'advanced'): void {
    this.activeLevel.set(level);
    this.selectedCommand.set(null);
  }

  toggleFavoritesOnly(): void {
    this.favoritesOnly.update((prev) => !prev);
  }

  toggleFavorite(cmdId: string, event?: Event): void {
    if (event) event.stopPropagation();
    this.favorites.update((prev) => {
      const next = new Set(prev);
      if (next.has(cmdId)) {
        next.delete(cmdId);
      } else {
        next.add(cmdId);
      }
      return next;
    });
  }

  isFavorite(cmdId: string): boolean {
    return this.favorites().has(cmdId);
  }

  resetAllFilters(): void {
    this.activeCategory.set('all');
    this.searchQuery.set('');
    this.activeLevel.set('all');
    this.favoritesOnly.set(false);
  }

  onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.searchQuery()) {
      event.preventDefault();
      this.searchQuery.set('');
    }
  }

  async copyCommand(): Promise<boolean> {
    const cmd = this.generatedCommand();
    if (!cmd) return false;
    const copied = await copyWithSignal(cmd, this.copied, 1500);
    this.announce(
      copied
        ? 'Command copied to clipboard.'
        : 'Copy failed. Select the command and copy it manually.',
    );
    return copied;
  }

  async copySnippet(text: string, key: string, event?: Event): Promise<boolean> {
    if (event) event.stopPropagation();
    if (!text) return false;
    const copied = await copyWithKeySignal(text, key, this.copiedInlineKey, 1500);
    this.announce(
      copied
        ? 'Snippet copied to clipboard.'
        : 'Copy failed. Select the snippet and copy it manually.',
    );
    return copied;
  }

  categoryLabelFor(cat: TerminalCategoryFilter): string {
    if (cat === 'all') return 'All';
    return this.categoryLabels[cat] ?? cat;
  }

  private announce(message: string): void {
    this.liveAnnouncement.set('');
    setTimeout(() => this.liveAnnouncement.set(message), 10);
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        searchQuery: this.searchQuery(),
        selectedCommandName: this.selectedCommand()?.name ?? null,
        paramValues: this.paramValues(),
      },
      output: { command: this.generatedCommand() },
      options: {
        activeCategory: this.activeCategory(),
        activeLevel: this.activeLevel(),
        favoritesOnly: this.favoritesOnly(),
        favorites: [...this.favorites()],
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    const rawCat = state.options['activeCategory'] as TerminalCategoryFilter;
    const category: TerminalCategoryFilter = VALID_CATEGORIES.has(rawCat) ? rawCat : 'git';
    this.activeCategory.set(category);

    const searchQuery = state.input['searchQuery'];
    this.searchQuery.set(typeof searchQuery === 'string' ? searchQuery : '');

    const rawLevel = state.options['activeLevel'];
    this.activeLevel.set(
      rawLevel === 'basic' || rawLevel === 'advanced' || rawLevel === 'all' ? rawLevel : 'all',
    );

    this.favoritesOnly.set(Boolean(state.options['favoritesOnly']));
    const rawFavs = state.options['favorites'];
    if (Array.isArray(rawFavs)) {
      this.favorites.set(new Set(rawFavs.filter((item): item is string => typeof item === 'string')));
    }

    const commandName = state.input['selectedCommandName'];
    const command =
      this.allCommands.find(
        (item) =>
          item.name === commandName && (category === 'all' || item.category === category),
      ) ?? null;
    this.selectedCommand.set(command);
    const defaultParams = Object.fromEntries(
      (command?.params ?? []).map((param) => [param.key, param.default]),
    );
    const savedParams = state.input['paramValues'];
    const mergedParams: Record<string, string> = { ...defaultParams };
    if (savedParams && typeof savedParams === 'object') {
      for (const [key, val] of Object.entries(savedParams)) {
        if (typeof val === 'string') {
          mergedParams[key] = val;
        }
      }
    }
    this.paramValues.set(mergedParams);
  }
}
