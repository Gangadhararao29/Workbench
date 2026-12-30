import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from './app';
import { provideRouter, RouteReuseStrategy, Router } from '@angular/router';
import { InstanceService } from './core/tool/tool-instance';
import { flushPendingToolLoads } from './core/tool/tool-registry';
import { routes } from './app.routes';
import { WorkbenchRouteReuseStrategy } from './core/route-reuse.strategy';
import { getNewYearCelebrationYear } from './core/seasonal-theme';

describe('App', () => {
  let component: App;
  let fixture: ComponentFixture<App>;
  let router: Router;
  let instanceService: InstanceService;

  beforeEach(async () => {
    try { window?.localStorage?.clear(); } catch {}

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        InstanceService,
        {
          provide: Router,
          useValue: {
            navigate: vi.fn()
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    instanceService = TestBed.inject(InstanceService);
    fixture = TestBed.createComponent(App);
    component = fixture.componentInstance;
    component.appData.setSeasonalThemePreference('new-year');
    component.isCompact.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(async () => {
    await flushPendingToolLoads();
  });

  it('should create the app shell', () => {
    expect(component).toBeTruthy();
  });

  it('should contain a router outlet', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
  });

  it('navigates to /tools/:toolType when openTool is called', () => {
    component.openTool('sql-formatter', 'sql');
    expect(router.navigate).toHaveBeenCalledWith(['/tools', 'sql-formatter']);
  });

  it('navigates to / when goHome is called', () => {
    component.goHome();
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('closes all tools and navigates to / when closeAllTools is called', () => {
    instanceService.open('json-formatter', 'json');
    expect(instanceService.instances().length).toBeGreaterThan(0);

    component.closeAllTools();
    expect(instanceService.instances()).toHaveLength(0);
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('toggles theme correctly', () => {
    const initial = component.isDark();
    component.toggleTheme();
    expect(component.isDark()).toBe(!initial);
  });

  it('handles global keyboard shortcuts for panels, theme, home, palette, and shortcuts dialog', () => {
    // Ctrl+K toggles command palette
    const paletteEvent = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true });
    component.onGlobalKeydown(paletteEvent);
    expect(paletteEvent.defaultPrevented).toBe(true);
    expect(component.paletteOpen()).toBe(true);

    // Ctrl+B toggles left tools sidebar
    const initialLeft = component.leftDrawerOpened();
    const sidebarEvent = new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, cancelable: true });
    component.onGlobalKeydown(sidebarEvent);
    expect(sidebarEvent.defaultPrevented).toBe(true);
    expect(component.leftDrawerOpened()).toBe(!initialLeft);

    // Ctrl+Alt+B toggles right options panel when allowed
    const initialRight = instanceService.rightDrawerOpened();
    const optionsEvent = new KeyboardEvent('keydown', {
      key: 'b',
      ctrlKey: true,
      altKey: true,
      cancelable: true,
    });
    component.onGlobalKeydown(optionsEvent);
    expect(optionsEvent.defaultPrevented).toBe(true);
    expect(instanceService.rightDrawerOpened()).toBe(!initialRight);

    // Ctrl+Alt+D toggles dark/light theme
    const initialDark = component.isDark();
    const themeEvent = new KeyboardEvent('keydown', {
      key: 'd',
      ctrlKey: true,
      altKey: true,
      cancelable: true,
    });
    component.onGlobalKeydown(themeEvent);
    expect(themeEvent.defaultPrevented).toBe(true);
    expect(component.isDark()).toBe(!initialDark);

    // ? opens shortcuts dialog and closes palette
    const shortcutsEvent = new KeyboardEvent('keydown', {
      key: '?',
      shiftKey: true,
      cancelable: true,
    });
    component.onGlobalKeydown(shortcutsEvent);
    expect(shortcutsEvent.defaultPrevented).toBe(true);
    expect(component.shortcutsOpen()).toBe(true);
    expect(component.paletteOpen()).toBe(false);

    // ? inside an input does not toggle shortcuts dialog
    const input = document.createElement('input');
    const editableEvent = new KeyboardEvent('keydown', {
      key: '?',
      shiftKey: true,
      cancelable: true,
    });
    Object.defineProperty(editableEvent, 'target', { value: input });
    component.onGlobalKeydown(editableEvent);
    expect(editableEvent.defaultPrevented).toBe(false);
    expect(component.shortcutsOpen()).toBe(true);

    // Ctrl+Alt+H navigates home and closes dialogs
    const homeEvent = new KeyboardEvent('keydown', {
      key: 'h',
      ctrlKey: true,
      altKey: true,
      cancelable: true,
    });
    component.onGlobalKeydown(homeEvent);
    expect(homeEvent.defaultPrevented).toBe(true);
    expect(component.shortcutsOpen()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('ignores Ctrl+Alt+B when the active tool has no options panel', () => {
    instanceService.open('guid-generator', 'general');
    component.isHomeRoute.set(false);
    fixture.detectChanges();
    expect(component.canOpenRightPanel()).toBe(false);
    expect(instanceService.rightDrawerOpened()).toBe(false);

    const optionsEvent = new KeyboardEvent('keydown', {
      key: 'b',
      ctrlKey: true,
      altKey: true,
      cancelable: true,
    });
    component.onGlobalKeydown(optionsEvent);
    expect(instanceService.rightDrawerOpened()).toBe(false);
  });

  it('uses the unified quick-jump search trigger in the toolbar instead of inline search inputs', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.app-toolbar .search-input')).toBeNull();
    expect(compiled.querySelector('app-tool-sidebar .sidebar-search-input')).toBeNull();
    expect(compiled.querySelector('.app-toolbar .palette-trigger')).toBeTruthy();
  });

  it('displays active tool category, name, and description in the toolbar and clears it on goHome', () => {
    component.openTool('json-formatter', 'json');
    instanceService.open('json-formatter', 'json');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const toolHeader = compiled.querySelector('.toolbar-tool-header');
    expect(toolHeader).toBeTruthy();
    expect(toolHeader?.querySelector('.breadcrumb-category')?.textContent?.trim()).toBe('JSON');
    expect(toolHeader?.querySelector('.tool-header-title')?.textContent?.trim()).toBe('Formatter');
    expect(toolHeader?.getAttribute('title')).toBe('Format, validate, and inspect JSON.');
    expect(compiled.querySelector('.app-shell.seasonal-disabled')).toBeNull();

    (compiled.querySelector('.toolbar-brand') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(compiled.querySelector('.toolbar-tool-header')).toBeNull();
    expect(instanceService.activeInstance()).toBeNull();
  });

  it('renders a separate home options panel in the right drawer when on home', () => {
    expect(component.isHomeRoute()).toBe(true);
    expect(component.canOpenRightPanel()).toBe(true);

    component.toggleRight();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(component.rightDrawer.opened).toBe(true);
    expect(compiled.querySelector('app-home-options-panel')).toBeTruthy();
    expect(compiled.querySelector('app-options-panel')).toBeNull();
  });

  it('renders accessible icon-only toolbar control buttons and a single theme icon button', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const controls = compiled.querySelectorAll('.toolbar-nav .toolbar-btn-icon');
    const labels = Array.from(controls).map((btn) => btn.getAttribute('aria-label') ?? '');

    expect(labels.some((label) => /Hide tools panel|Show tools panel/.test(label))).toBe(true);
    expect(labels.some((label) => /Hide options panel|Show options panel/.test(label))).toBe(true);
    expect(compiled.querySelectorAll('.theme-picker-trigger')).toHaveLength(1);
    expect(compiled.querySelector('.theme-quick-toggle')).toBeNull();
  });

  it('uses the terminal logo on the brand button and navigates home when clicked', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const brandBtn = compiled.querySelector('.toolbar-brand') as HTMLButtonElement;
    const logoIcon = brandBtn.querySelector('.app-icon');

    expect(brandBtn).toBeTruthy();
    expect(logoIcon?.textContent?.trim()).toBe('terminal');

    brandBtn.click();
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('does not render any title snow accent', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand-snow')).toBeNull();
  });

  it('renders a small decorative New Year starburst accent near the brand and hides it when disabled', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand-new-year')).toBeTruthy();
    expect(compiled.querySelector('.brand-kite')).toBeNull();
    expect(compiled.querySelector('.brand-gift')).toBeNull();

    component.appData.setSeasonalEffectsEnabled(false);
    fixture.detectChanges();
    expect(compiled.querySelector('.brand-new-year')).toBeNull();
  });

  it('renders the New Year celebration scene along the toolbar bottom row and hides it when disabled', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(component.appData.activeSeasonalTheme().id).toBe('new-year');
    expect(compiled.querySelector('.toolbar-new-year-row')).toBeTruthy();
    expect(compiled.querySelector('.toolbar-skyline')).toBeTruthy();
    expect(compiled.querySelector('[data-landmark="eiffel-tower"]')).toBeTruthy();
    expect(compiled.querySelector('[data-landmark="big-ben"]')).toBeTruthy();
    expect(compiled.querySelector('[data-landmark="times-square"]')).toBeTruthy();
    expect(compiled.querySelector('[data-landmark="sydney-bridge"]')).toBeTruthy();
    expect(compiled.querySelector('[data-landmark="sydney-opera"]')).toBeTruthy();
    expect(compiled.querySelector('[data-landmark="celebration-ship"]')).toBeTruthy();
    expect(compiled.querySelectorAll('.ny-toolbar-firework').length).toBe(3);
    expect(compiled.querySelector('.ny-year-accent')).toBeNull();

    component.appData.setSeasonalAnimationsEnabled(false);
    fixture.detectChanges();
    expect(compiled.querySelector('.app-shell.seasonal-animations-disabled')).toBeTruthy();
    expect(compiled.querySelector('.toolbar-new-year-row')).toBeTruthy();

    component.appData.setSeasonalEffectsEnabled(false);
    fixture.detectChanges();
    expect(compiled.querySelector('.toolbar-new-year-row')).toBeNull();
  });

  it('adapts toolbar icons and drawer behavior in a compact viewport', () => {
    component.isCompact.set(true);
    component.leftDrawerOpened.set(false);
    instanceService.setRightDrawer(false);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const icons = Array.from(compiled.querySelectorAll('.toolbar-nav .toolbar-btn-icon mat-icon')).map(
      (icon) => icon.textContent?.trim(),
    );
    const navText = compiled.querySelector('.toolbar-nav')?.textContent ?? '';

    expect(icons).toEqual(['apps', 'tune']);
    expect(navText).not.toContain('Home');
    expect(component.leftDrawer.mode).toBe('over');
    expect(component.rightDrawer.mode).toBe('over');
  });

});

describe('App navigation with RouteReuseStrategy', () => {
  let component: App;
  let fixture: ComponentFixture<App>;
  let router: Router;
  let instanceService: InstanceService;

  beforeEach(async () => {
    try { window?.localStorage?.clear(); } catch {}

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        { provide: RouteReuseStrategy, useClass: WorkbenchRouteReuseStrategy },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    fixture = TestBed.createComponent(App);
    component = fixture.componentInstance;
    component.isCompact.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(async () => {
    await flushPendingToolLoads();
  });

  it('restores active instance and options panel when returning to the same tool from Home', async () => {
    await router.navigate(['/tools', 'json-formatter']);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(instanceService.activeInstance()?.toolType).toBe('json-formatter');
    expect(instanceService.rightDrawerOpened()).toBe(true);
    expect(compiled.querySelector('app-options-panel')).toBeTruthy();

    // Go Home while options drawer stays open with Home options
    component.goHome();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.isHomeRoute()).toBe(true);
    expect(instanceService.activeInstance()).toBeNull();
    expect(instanceService.rightDrawerOpened()).toBe(true);
    expect(compiled.querySelector('app-home-options-panel')).toBeTruthy();
    expect(compiled.querySelector('app-options-panel')).toBeNull();

    // Navigate back to the same tool (json-formatter)
    component.openTool('json-formatter', 'json');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.isHomeRoute()).toBe(false);
    expect(instanceService.activeInstance()?.toolType).toBe('json-formatter');
    expect(instanceService.rightDrawerOpened()).toBe(true);
    expect(component.canOpenRightPanel()).toBe(true);
    expect(compiled.querySelector('app-options-panel')).toBeTruthy();
    expect(compiled.querySelector('app-home-options-panel')).toBeNull();
  });

  it('restores the previously active tab when returning to a multi-tab tool from Home', async () => {
    await router.navigate(['/tools', 'json-formatter']);
    await fixture.whenStable();
    fixture.detectChanges();

    const secondTab = instanceService.open('json-formatter', 'json');
    fixture.detectChanges();
    expect(instanceService.activeInstance()?.id).toBe(secondTab.id);

    component.goHome();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(instanceService.activeInstance()).toBeNull();

    await router.navigate(['/tools', 'json-formatter']);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(instanceService.activeInstance()?.id).toBe(secondTab.id);
    expect((fixture.nativeElement as HTMLElement).querySelector('app-options-panel')).toBeTruthy();
  });

  it('closes the right drawer when returning to a tool without sidebar options after opening Home options', async () => {
    await router.navigate(['/tools', 'guid-generator']);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(instanceService.rightDrawerOpened()).toBe(false);

    component.goHome();
    await fixture.whenStable();
    component.toggleRight();
    fixture.detectChanges();
    expect(instanceService.rightDrawerOpened()).toBe(true);

    await router.navigate(['/tools', 'guid-generator']);
    await fixture.whenStable();
    fixture.detectChanges();
    for (let attempt = 0; attempt < 5 && instanceService.rightDrawerOpened(); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();
    }

    expect(instanceService.activeInstance()?.toolType).toBe('guid-generator');
    expect(instanceService.rightDrawerOpened()).toBe(false);
  });
});
