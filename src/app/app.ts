import { Component, HostListener, signal, computed, effect, untracked, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatSidenavModule, MatSidenav } from '@angular/material/sidenav';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InstanceService } from './core/tool/tool-instance';
import { AppDataService } from './core/app-data.service';
import { findToolDefinition } from './core/tool/tool-registry';
import { GoogleAnalyticsService } from './core/google-analytics.service';
import { ToolSidebar } from './shell/tool-sidebar/tool-sidebar';
import { OptionsPanel } from './shell/options-panel/options-panel';
import { HomeOptionsPanel } from './home/home-options-panel/home-options-panel';
import { ThemePicker } from './shell/theme-picker/theme-picker';
import { SeasonalBrandAccent } from './shared/seasonal/seasonal-brand-accent';
import { SeasonalEffect } from './shared/seasonal/seasonal-effect';
import { SeasonalToolbarScene } from './shared/seasonal/seasonal-toolbar-scene';
import { CommandPalette } from './shell/command-palette/command-palette';
import { ShortcutsDialog } from './shell/shortcuts-dialog/shortcuts-dialog';
import {
  formatShortcut,
  isMacPlatform,
  matchGlobalShortcut,
} from './shell/keyboard-shortcuts';

const COMPACT_MEDIA_QUERY = '(max-width: 1024px)';

@Component({
  selector: 'app-root',
  standalone: true,
  host: { class: 'block h-dvh' },
  imports: [
    CommonModule,
    RouterModule,
    MatToolbarModule,
    MatSidenavModule,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    ToolSidebar,
    OptionsPanel,
    HomeOptionsPanel,
    ThemePicker,
    SeasonalBrandAccent,
    SeasonalEffect,
    SeasonalToolbarScene,
    CommandPalette,
    ShortcutsDialog,
  ],
  templateUrl: './app.html',
  styleUrls: ['./app.css'],
})
export class App {
  @ViewChild('leftDrawer') leftDrawer!: MatSidenav;
  @ViewChild('rightDrawer') rightDrawer!: MatSidenav;

  public instanceService = inject(InstanceService);
  readonly appData = inject(AppDataService);
  private readonly googleAnalytics = inject(GoogleAnalyticsService);
  private router = inject(Router);
  private breakpointObserver = inject(BreakpointObserver);
  private lastActiveInstanceId: string | null = null;

  isDark = this.appData.isDark;
  isCompact = signal(this.breakpointObserver.isMatched(COMPACT_MEDIA_QUERY));
  leftDrawerOpened = signal(!this.isCompact());
  paletteOpen = signal(false);
  shortcutsOpen = signal(false);
  readonly isMac = isMacPlatform();
  readonly shortcuts = {
    palette: formatShortcut('palette', this.isMac),
    goHome: formatShortcut('goHome', this.isMac),
    toggleSidebar: formatShortcut('toggleSidebar', this.isMac),
    toggleOptions: formatShortcut('toggleOptions', this.isMac),
    toggleTheme: formatShortcut('toggleTheme', this.isMac),
  };
  private currentRouteToolType = signal<string | null>(null);
  isHomeRoute = signal<boolean>(true);

  canOpenRightPanel = computed(
    () => this.isHomeRoute() || this.instanceService.hasOptions(),
  );

  activeToolHeader = computed(() => {
    if (this.isHomeRoute()) return null;
    const inst = this.instanceService.activeInstance();
    const toolType = inst?.toolType ?? this.currentRouteToolType();
    if (!toolType) return null;
    const def = findToolDefinition(toolType);
    if (!def) return null;
    return {
      category: def.group.label,
      name: def.tool.label,
      description: def.tool.description,
    };
  });

  constructor() {
    if (this.router?.url) {
      this.syncRouteState(this.router.url);
    }

    this.router?.events
      ?.pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.syncRouteState(event.urlAfterRedirects || event.url);
        if (this.isCompact()) {
          this.leftDrawerOpened.set(false);
        }
      });

    this.breakpointObserver
      .observe(COMPACT_MEDIA_QUERY)
      .pipe(takeUntilDestroyed())
      .subscribe((state) => {
        const compact = state.matches;
        const wasCompact = this.isCompact();
        this.isCompact.set(compact);
        if (compact && !wasCompact) {
          this.leftDrawerOpened.set(false);
          this.instanceService.setRightDrawer(false);
        } else if (!compact && wasCompact) {
          this.leftDrawerOpened.set(true);
        }
      });

    effect(() => {
      const activeId = this.instanceService.activeInstance()?.id ?? null;
      if (activeId !== this.lastActiveInstanceId) {
        this.lastActiveInstanceId = activeId;
        if (activeId && this.isCompact()) {
          untracked(() => this.instanceService.setRightDrawer(false));
        }
      }
    });

    effect(() => {
      if (!this.canOpenRightPanel() && this.instanceService.rightDrawerOpened()) {
        untracked(() => this.instanceService.setRightDrawer(false));
      }
    });
  }

  private syncRouteState(url: string): void {
    const cleanUrl = (url || '').split('?')[0].split('#')[0];
    const match = cleanUrl.match(/^\/tools\/([^/]+)/);
    const isHome = cleanUrl === '/' || cleanUrl === '';
    const toolType = match ? match[1] : null;
    this.currentRouteToolType.set(toolType);
    this.isHomeRoute.set(isHome);
    if (isHome) {
      this.instanceService.goHome();
    } else if (toolType) {
      this.appData.recordRecentTool(toolType);
    }
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    const shortcut = matchGlobalShortcut(event);
    if (!shortcut) return;

    event.preventDefault();
    switch (shortcut) {
      case 'palette':
        this.shortcutsOpen.set(false);
        this.paletteOpen.update((v) => !v);
        break;
      case 'toggleSidebar':
        this.toggleLeft();
        break;
      case 'toggleOptions':
        if (this.canOpenRightPanel()) {
          this.toggleRight();
        }
        break;
      case 'toggleTheme':
        this.toggleTheme();
        break;
      case 'goHome':
        this.paletteOpen.set(false);
        this.shortcutsOpen.set(false);
        this.goHome();
        break;
      case 'showShortcuts':
        if (this.paletteOpen()) {
          this.paletteOpen.set(false);
        }
        this.shortcutsOpen.update((v) => !v);
        break;
    }
  }

  openPalette(): void {
    this.shortcutsOpen.set(false);
    this.paletteOpen.set(true);
  }

  closePalette(): void {
    this.paletteOpen.set(false);
  }

  openShortcuts(): void {
    this.paletteOpen.set(false);
    this.shortcutsOpen.set(true);
  }

  closeShortcuts(): void {
    this.shortcutsOpen.set(false);
  }

  toggleTheme(): void {
    this.appData.toggleTheme();
  }

  toggleLeft(): void {
    this.leftDrawerOpened.update((v) => !v);
  }

  toggleRight(): void {
    this.instanceService.toggleRightDrawer();
  }

  openTool(toolType: string, _groupId: string): void {
    this.isHomeRoute.set(false);
    this.currentRouteToolType.set(toolType);
    this.appData.recordRecentTool(toolType);
    const existing = this.instanceService.instances().filter((i) => i.toolType === toolType);
    if (existing.length === 0) {
      this.instanceService.open(toolType, _groupId);
    } else if (existing.length === 1) {
      this.instanceService.select(existing[0].id);
    }
    if (this.isCompact()) {
      this.leftDrawerOpened.set(false);
    }
    this.router.navigate(['/tools', toolType]);
  }

  closeAllTools(): void {
    this.instanceService.closeAll();
    this.currentRouteToolType.set(null);
    this.isHomeRoute.set(true);
    if (this.isCompact()) {
      this.leftDrawerOpened.set(false);
    }
    this.router.navigate(['/']);
  }

  goHome(): void {
    this.instanceService.goHome();
    this.currentRouteToolType.set(null);
    this.isHomeRoute.set(true);
    if (this.isCompact()) {
      this.leftDrawerOpened.set(false);
    }
    this.router.navigate(['/']);
  }
}
