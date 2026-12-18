import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { SqlToJson } from './sql-to-json';

describe('SqlToJson', () => {
  let component: SqlToJson;
  let fixture: ComponentFixture<SqlToJson>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SqlToJson] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('sql-to-json');
    fixture = TestBed.createComponent(SqlToJson);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('converts default SSMS grid input into a pretty JSON array of objects', () => {
    expect(component.errorMessage()).toBe('');
    expect(component.rowCount()).toBe(3);
    expect(component.columnCount()).toBe(6);

    const parsed = JSON.parse(component.result());
    expect(parsed[0]).toEqual({
      Id: 1,
      Username: 'ada_lovelace',
      Email: 'ada@analytical.org',
      Balance: 250.75,
      IsActive: true,
      Notes: null,
    });
    expect(parsed[1].Notes).toBe('');
  });

  it('switches between pretty and minified JSON output', () => {
    component.onInputChange('Id\tName\n1\tAda');
    expect(component.result()).toContain('\n');

    component.setOutputFormat('minified');
    expect(component.result()).toBe('[{"Id":1,"Name":"Ada"}]');
  });

  it('validates duplicate headers and surfaces the error banner', () => {
    component.onInputChange('Id\tName\tName\n1\tAda\tAdmin');
    fixture.detectChanges();

    expect(component.errorMessage()).toContain('Duplicate column header');
    expect(component.result()).toBe('');
    const alertEl = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement | null;
    expect(alertEl?.textContent).toContain('Duplicate column header');
  });

  it('supports toggling firstRowAsHeaders off and clearing/reloading example', () => {
    component.onInputChange('1\tAda\ttrue\n2\tGrace\tNULL');
    component.setFirstRowAsHeaders(false);

    expect(JSON.parse(component.result())).toEqual([
      { column_1: 1, column_2: 'Ada', column_3: true },
      { column_1: 2, column_2: 'Grace', column_3: null },
    ]);

    component.clear();
    expect(component.input()).toBe('');
    expect(component.result()).toBe('');

    component.loadExample();
    expect(component.firstRowAsHeaders()).toBe(true);
    expect(component.rowCount()).toBe(3);
  });
});
