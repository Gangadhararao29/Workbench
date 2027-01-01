import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Home } from './home';
import { Router } from '@angular/router';
import { InstanceService } from '../core/tool/tool-instance';
import { AppDataService } from '../core/app-data.service';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;
  let router: Router;

  beforeEach(async () => {
    try {
      window?.localStorage?.clear();
    } catch {}

    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        {
          provide: Router,
          useValue: {
            navigate: vi.fn()
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    try {
      window?.localStorage?.clear();
    } catch {}
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders available tools by default', () => {
    expect(component.activeHomeTab()).toBe('tools');
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.home-groups')).toBeTruthy();
  });

  it('sets data-group attributes on tool category sections', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const groups = Array.from(compiled.querySelectorAll('.home-group[data-group]')).map((el) =>
      el.getAttribute('data-group'),
    );
    expect(groups).toEqual(['json', 'sql', 'dotnet', 'api', 'frontend', 'general', 'references']);
  });

  it('renders beta badge and version badge in header', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const betaBadge = compiled.querySelector('.badge-beta');
    const versionBadge = compiled.querySelector('.badge-version');

    expect(betaBadge?.textContent).toContain('Beta');
    expect(versionBadge?.textContent).toContain('v26.12');
  });

  it('navigates to tool page when openTool is called', () => {
    component.openTool('json-formatter');
    expect(router.navigate).toHaveBeenCalledWith(['/tools', 'json-formatter']);
  });

  it('renders tabs in order: Available Tools, History, Changelog, Feedback', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const tabs = Array.from(compiled.querySelectorAll('[role="tab"]')).map((el) =>
      el.textContent?.trim(),
    );

    expect(tabs.length).toBe(4);
    expect(tabs[0]).toContain('Available Tools');
    expect(tabs[1]).toContain('History');
    expect(tabs[2]).toContain('Changelog');
    expect(tabs[3]).toContain('Feedback');
    expect(compiled.textContent).not.toContain('Upcoming Features');
  });

  it('switches tabs to history and shows open, recent, and recently closed tabs', () => {
    const instanceService = TestBed.inject(InstanceService);
    const appData = TestBed.inject(AppDataService);
    const open = instanceService.open('json-formatter', 'json');
    const closed = instanceService.open('sql-formatter', 'sql');
    instanceService.close(closed.id);
    appData.recordRecentTool('json-formatter');
    appData.recordRecentTool('curl-converter');

    component.activeHomeTab.set('history');
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Open tabs');
    expect(text).toContain(open.label);
    expect(text).toContain('Recently used');
    expect(text).toContain('cURL Converter');
    expect(text).toContain('Recently closed tabs');
    expect(text).toContain(closed.label);
    expect(component.recentTools().map((item) => item.tool.type)).toEqual(['curl-converter']);

    const openCard = fixture.nativeElement.querySelector('.home-open-tab-card') as HTMLElement;
    expect(openCard).toBeTruthy();
    expect(openCard.textContent).toContain('JSON');
    expect(openCard.textContent).toContain('Formatter');
    expect(openCard.textContent).toContain(open.label);
    expect(openCard.textContent).toContain('Opened');
    expect(openCard.getAttribute('aria-label')).toBe(`Open Formatter (${open.label})`);

    const closedItem = fixture.nativeElement.querySelector('.history-closed-reopen') as HTMLElement;
    expect(closedItem).toBeTruthy();
    expect(closedItem.textContent).toContain('Formatter');
    expect(closedItem.textContent).toContain('SQL');
    expect(closedItem.textContent).toContain(closed.label);

    component.reopenClosedTab(closed.id);
    expect(appData.closedTabsCount()).toBe(0);
    expect(appData.openTabsCount()).toBe(2);

    instanceService.close(closed.id);
    component.removeClosedTab(closed.id);
    expect(appData.closedTabsCount()).toBe(0);
  });

  it('orders open tabs in descending order with newest first', () => {
    const instanceService = TestBed.inject(InstanceService);
    const first = instanceService.open('json-formatter', 'json');
    const second = instanceService.open('sql-formatter', 'sql');

    expect(component.openTabItems().map((item) => item.tab.id)).toEqual([second.id, first.id]);
  });

  it('switches tabs to changelog and renders app-changelog', () => {
    component.activeHomeTab.set('changelog');
    fixture.detectChanges();
    expect(component.activeHomeTab()).toBe('changelog');
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-changelog')).toBeTruthy();
  });

  it('supports arrow-key navigation across tabs', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const toolsTab = compiled.querySelector('#tab-tools') as HTMLButtonElement;
    toolsTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(component.activeHomeTab()).toBe('history');

    const historyTab = compiled.querySelector('#tab-history') as HTMLButtonElement;
    historyTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(component.activeHomeTab()).toBe('changelog');

    const changelogTab = compiled.querySelector('#tab-changelog') as HTMLButtonElement;
    changelogTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(component.activeHomeTab()).toBe('feedback');
  });

  it('renders GitHub contribute link in footer', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const githubLink = compiled.querySelector('footer.home-contribute-footer a.github-link-btn') as HTMLAnchorElement;
    expect(githubLink).toBeTruthy();
    expect(githubLink.href).toContain('https://github.com/Gangadhararao29/Workbench');
  });

  it('switches tabs to feedback and renders app-feedback', () => {
    component.activeHomeTab.set('feedback');
    fixture.detectChanges();
    expect(component.activeHomeTab()).toBe('feedback');
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-feedback')).toBeTruthy();
  });

  it('filters tool groups when search query is present', () => {
    component.searchQuery.set('curl');
    fixture.detectChanges();

    const filtered = component.filteredToolGroups();
    const allMatching = filtered.flatMap((g) => g.tools).map((t) => t.type);

    expect(allMatching).toContain('curl-converter');
    expect(allMatching).toContain('http-request-builder');
    expect(allMatching).toContain('openapi-inspector');
    expect(allMatching).toContain('terminal');
    expect(allMatching).not.toContain('guid-generator');
  });

  it('clears search when clearSearch is called', () => {
    component.searchQuery.set('curl');
    expect(component.searchQuery()).toBe('curl');

    component.clearSearch();
    expect(component.searchQuery()).toBe('');
  });
});
