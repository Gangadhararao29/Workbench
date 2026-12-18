import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Home } from './home';
import { Router } from '@angular/router';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;
  let router: Router;

  beforeEach(async () => {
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

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders available tools by default', () => {
    expect(component.activeHomeTab()).toBe('tools');
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.home-groups')).toBeTruthy();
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

  it('renders tabs with Changelog immediately to the left of Feedback and no Upcoming Features', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const tabs = Array.from(compiled.querySelectorAll('[role="tab"]')).map((el) =>
      el.textContent?.trim(),
    );

    expect(tabs.length).toBe(3);
    expect(tabs[0]).toContain('Available Tools');
    expect(tabs[1]).toContain('Changelog');
    expect(tabs[2]).toContain('Feedback');
    expect(compiled.textContent).not.toContain('Upcoming Features');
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
