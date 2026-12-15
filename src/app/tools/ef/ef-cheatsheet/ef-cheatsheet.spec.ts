import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { EF_CHEATSHEET_PATTERNS } from '../../../core/references/ef-cheatsheet';
import { EfCheatsheet } from './ef-cheatsheet';

describe('EfCheatsheet', () => {
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [EfCheatsheet] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
  });

  it('renders all EF Core cheatsheet patterns and filters by search query', () => {
    const instance = instanceService.open('ef-cheatsheet');
    const fixture: ComponentFixture<EfCheatsheet> = TestBed.createComponent(EfCheatsheet);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    expect(fixture.componentInstance.results().length).toBe(EF_CHEATSHEET_PATTERNS.length);

    fixture.componentInstance.onQueryChange('executedelete');
    fixture.detectChanges();

    const filtered = fixture.componentInstance.results();
    expect(filtered.length).toBe(1);
    expect(filtered[0].title).toContain('ExecuteDelete');
    expect(instanceService.getState(instance.id)?.input['query']).toBe('executedelete');
  });

  it('filters patterns by selected category and persists option state', () => {
    const instance = instanceService.open('ef-cheatsheet');
    const fixture: ComponentFixture<EfCheatsheet> = TestBed.createComponent(EfCheatsheet);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    fixture.componentInstance.onCategoryChange('Create, Update & Delete');
    fixture.detectChanges();

    const filtered = fixture.componentInstance.results();
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((p) => p.category === 'Create, Update & Delete')).toBe(true);
    expect(instanceService.getState(instance.id)?.options['category']).toBe(
      'Create, Update & Delete',
    );
  });

  it('shows empty state when no patterns match the search query', () => {
    const instance = instanceService.open('ef-cheatsheet');
    const fixture: ComponentFixture<EfCheatsheet> = TestBed.createComponent(EfCheatsheet);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    fixture.componentInstance.onQueryChange('nonexistent-xyz-pattern');
    fixture.detectChanges();

    expect(fixture.componentInstance.results()).toEqual([]);
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.empty-state-box')?.textContent).toContain(
      'No matching EF Core patterns found.',
    );
  });

  it('exposes filter state and reports compatible EF Core examples', () => {
    const instance = instanceService.open('ef-cheatsheet');
    const fixture: ComponentFixture<EfCheatsheet> = TestBed.createComponent(EfCheatsheet);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('[aria-label="Search EF Core examples"]')).not.toBeNull();
    expect(compiled.querySelector('[role="group"]')).not.toBeNull();
    expect(compiled.querySelector('.category-pill[aria-pressed="true"]')?.textContent).toContain(
      'All',
    );
    expect(compiled.querySelector('.result-count')?.textContent).toContain(
      `${EF_CHEATSHEET_PATTERNS.length} of`,
    );

    const findExample = EF_CHEATSHEET_PATTERNS.find((pattern) =>
      pattern.title.startsWith('Get Single Record'),
    );
    expect(findExample?.code).toContain('FindAsync(new object?[] { orderId }, ct)');
  });
});
