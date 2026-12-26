import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { SqlSearch } from './sql-search';

describe('SQL Search state', () => {
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SqlSearch] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
  });

  it('initializes and persists favorites without a state feedback loop', () => {
    const instance = instanceService.open('sql-search');
    const fixture: ComponentFixture<SqlSearch> = TestBed.createComponent(SqlSearch);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    expect(fixture.componentInstance.results().length).toBeGreaterThan(0);

    fixture.componentInstance.toggleFavorite('Find a table or column');
    fixture.detectChanges();

    expect(instanceService.getState(instance.id)?.options['favorites']).toEqual([
      'Find a table or column',
    ]);
  });

  it('rejects duplicate snippet titles without case sensitivity', () => {
    const instance = instanceService.open('sql-search');
    const fixture = TestBed.createComponent(SqlSearch);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.openAddForm();
    component.formTitle = 'find a TABLE or column';
    component.formSql = 'SELECT 1;';
    component.submitSnippet();

    expect(component.formError).toBe('A snippet with this title already exists.');
    expect(component.userSnippets()).toEqual([]);
  });
});