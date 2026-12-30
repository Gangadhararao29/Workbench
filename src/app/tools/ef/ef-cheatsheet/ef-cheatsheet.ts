import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { HighlightedCode } from '../../../shared/highlighted-code/highlighted-code';
import { copyWithKeySignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import {
  EF_CHEATSHEET_CATEGORIES,
  EF_CHEATSHEET_PATTERNS,
  type EfCheatsheetPattern,
} from '../../../core/references/ef-cheatsheet';

@Component({
  selector: 'app-ef-cheatsheet',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatIconModule, MatTooltipModule, HighlightedCode],
  templateUrl: './ef-cheatsheet.html',
  styleUrls: ['./ef-cheatsheet.css'],
})
export class EfCheatsheet implements OnInit {
  @Input({ required: true }) instanceId!: string;

  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);

  readonly categories: readonly string[] = ['All', ...EF_CHEATSHEET_CATEGORIES];
  readonly patterns = EF_CHEATSHEET_PATTERNS;

  query = signal('');
  category = signal<string>('All');
  copiedTitle = signal<string | null>(null);
  copyAnnouncement = signal('');
  private toolState: ToolState | null = null;

  results = computed<EfCheatsheetPattern[]>(() => {
    const selectedCategory = this.category();
    const base =
      selectedCategory === 'All'
        ? this.patterns
        : this.patterns.filter((pattern) => pattern.category === selectedCategory);

    const terms = this.query().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return base;

    return base
      .map((pattern) => {
        const titleLower = pattern.title.toLowerCase();
        const metaLower = `${pattern.category} ${pattern.tags}`.toLowerCase();
        const searchable =
          `${titleLower} ${pattern.description} ${metaLower} ${pattern.efVersion} ${pattern.note ?? ''} ${pattern.code}`.toLowerCase();
        const score = terms.reduce((total, term) => {
          if (!searchable.includes(term)) return total;
          if (titleLower.includes(term)) return total + 3;
          if (metaLower.includes(term)) return total + 2;
          return total + 1;
        }, 0);
        return { pattern, score };
      })
      .filter((item) => item.score >= terms.length)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.pattern);
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'ef-cheatsheet');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: { query: this.query() },
      output: {},
      options: { category: this.category() },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.query.set(state.input['query'] ?? '');
    const savedCategory = state.options['category'];
    this.category.set(
      typeof savedCategory === 'string' && this.categories.includes(savedCategory)
        ? savedCategory
        : 'All',
    );
  }

  onQueryChange(query: string): void {
    this.query.set(query);
  }

  onCategoryChange(category: string): void {
    this.category.set(category);
  }

  resetFilters(): void {
    this.query.set('');
    this.category.set('All');
  }

  async copyCode(pattern: EfCheatsheetPattern, event?: Event): Promise<boolean> {
    if (event) event.stopPropagation();
    const copied = await copyWithKeySignal(pattern.code, pattern.title, this.copiedTitle);
    this.copyAnnouncement.set(
      copied
        ? `${pattern.title} copied to clipboard.`
        : 'Copy failed. Select the code and copy it manually.',
    );
    return copied;
  }
}
