import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToolSidebar } from './tool-sidebar';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';

describe('ToolSidebar', () => {
  let component: ToolSidebar;
  let fixture: ComponentFixture<ToolSidebar>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ToolSidebar],
      providers: [
        {
          provide: Router,
          useValue: {
            url: '/tools/sql-formatter',
            events: new Subject(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ToolSidebar);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should detect active tool from current router url', () => {
    expect(component.isToolActive('sql-formatter')).toBe(true);
    expect(component.isToolActive('json-formatter')).toBe(false);
  });

  it('should allow activeToolType input to override current url', () => {
    component.activeToolType = 'diff';
    expect(component.isToolActive('diff')).toBe(true);
    expect(component.isToolActive('sql-formatter')).toBe(false);
  });

  it('should expand the group containing the active tool', () => {
    const sqlGroup = component.groups.find((g) => g.id === 'sql')!;
    const jsonGroup = component.groups.find((g) => g.id === 'json')!;

    expect(component.isGroupExpanded(sqlGroup)).toBe(true);
    expect(component.isGroupExpanded(jsonGroup)).toBe(false);
  });

  it('should auto-expand matching groups when search query is present', () => {
    component.searchQuery = 'curl';
    const apiGroup = component.groups.find((g) => g.id === 'api')!;
    expect(component.isGroupExpanded(apiGroup)).toBe(true);
  });

  it('should filter groups and tools by keywords and descriptions', () => {
    component.searchQuery = 'curl';
    const filtered = component.filteredGroups;
    const allMatchingToolTypes = filtered.flatMap((g) => g.tools).map((t) => t.type);

    expect(allMatchingToolTypes).toContain('curl-converter');
    expect(allMatchingToolTypes).toContain('http-request-builder');
    expect(allMatchingToolTypes).toContain('openapi-inspector');
    expect(allMatchingToolTypes).toContain('terminal');

    expect(allMatchingToolTypes).not.toContain('guid-generator');
    expect(allMatchingToolTypes).not.toContain('json-formatter');
  });

  it('should return empty list when no tool matches search query', () => {
    component.searchQuery = 'xyznonexistenttoolterm123';
    expect(component.filteredGroups.length).toBe(0);
  });

  it('should hide search input by default and render it when showSearch is enabled', () => {
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.sidebar-search-input')).toBeNull();

    fixture.componentRef.setInput('showSearch', true);
    fixture.detectChanges();
    const input = compiled.querySelector('.sidebar-search-input') as HTMLInputElement;
    expect(input).toBeTruthy();

    const emitted: string[] = [];
    component.searchQueryChange.subscribe((v) => emitted.push(v));

    input.value = 'json';
    input.dispatchEvent(new Event('input'));
    expect(emitted).toEqual(['json']);
    expect(component.searchQuery).toBe('json');
  });

  it('should not render a standalone Home button in the sidebar', () => {
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.sidebar-home-btn')).toBeNull();
  });

  it('should filter by selected category and expand it', () => {
    component.onCategoryChange('sql');
    expect(component.filteredGroups).toHaveLength(1);
    expect(component.filteredGroups[0].id).toBe('sql');
    expect(component.isGroupExpanded(component.filteredGroups[0])).toBe(true);
  });
});

