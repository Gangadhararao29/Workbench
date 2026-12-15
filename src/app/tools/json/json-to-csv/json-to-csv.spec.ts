import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { JsonToCsv } from './json-to-csv';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('JsonToCsv', () => {
  let component: JsonToCsv;
  let fixture: ComponentFixture<JsonToCsv>;
  let instanceService: InstanceService;

  const setupComponent = async (queryParams: Record<string, string> = {}) => {
    await TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [JsonToCsv],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(queryParams),
            },
          },
        },
      ],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    fixture = TestBed.createComponent(JsonToCsv);
    component = fixture.componentInstance;
    const instance = instanceService.open('json-to-csv');
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
    return instance;
  };

  it('creates and converts the default preset JSON to CSV', async () => {
    await setupComponent();
    expect(component).toBeTruthy();
    expect(component.mode()).toBe('json-to-csv');
    expect(component.result()).toContain('id,name,email,meta.role,meta.active');
    expect(component.rowCount()).toBe(3);
  });

  it('swaps direction cleanly between JSON → CSV and CSV → JSON', async () => {
    await setupComponent();
    component.onInputChange('[{"id":1,"name":"Ada"}]');
    expect(component.result()).toBe('id,name\n1,Ada');

    component.swapDirection();
    expect(component.mode()).toBe('csv-to-json');
    expect(component.input()).toBe('id,name\n1,Ada');
    expect(JSON.parse(component.result())).toEqual([{ id: 1, name: 'Ada' }]);
  });

  it('loads the example in the active mode and supports formatInput / minifyInput', async () => {
    await setupComponent();
    component.clear();
    expect(component.input()).toBe('');

    component.loadExample();
    expect(component.activePreset()).toBe('Users Directory');
    expect(component.result()).toContain('id,name,email,meta.role,meta.active');

    component.minifyInput();
    expect(component.input()).not.toContain('\n');

    component.formatInput();
    expect(component.input()).toContain('\n');

    component.setMode('csv-to-json');
    expect(component.input()).toContain('id,name,email,meta.role,meta.active');

    component.clear();
    component.loadExample();
    expect(component.input()).toContain('id,name,email,meta.role,meta.active');
    expect(JSON.parse(component.result()).length).toBe(3);
  });

  it('opens in csv-to-json mode when redirected with ?mode=csv-to-json', async () => {
    await setupComponent({ mode: 'csv-to-json' });
    expect(component.mode()).toBe('csv-to-json');
    expect(component.input()).toContain('id,name,email,meta.role,meta.active');
    expect(JSON.parse(component.result()).length).toBe(3);
  });

  it('migrates legacy jsonInput state when restoring an older json-to-csv instance', async () => {
    const instance = await setupComponent();
    instanceService.updateState(instance.id, {
      input: { document: undefined as any, jsonInput: '[{"sku":"A1","qty":2}]' },
      output: {},
      options: { delimiter: ';', includeHeader: true, flattenNested: true, escapeFormula: false },
    });

    component.ngOnInit();
    expect(component.input()).toBe('[{"sku":"A1","qty":2}]');
    expect(component.result()).toBe('sku;qty\nA1;2');
  });

  it('reports parse errors clearly for invalid JSON', async () => {
    await setupComponent();
    component.onInputChange('{ invalid json');
    expect(component.errorMessage()).toBeTruthy();
    expect(component.rowCount()).toBe(0);
  });

  it('unflattens dot-notation CSV headers into nested JSON objects when enabled', async () => {
    const instance = await setupComponent({ mode: 'csv-to-json' });
    component.onInputChange('id,m.a,m.b\n1,alpha,true');
    expect(JSON.parse(component.result())).toEqual([
      { id: 1, m: { a: 'alpha', b: true } },
    ]);

    instanceService.updateState(instance.id, {
      options: { unflattenNested: false },
    });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.errorMessage()).toBe('');
    expect(JSON.parse(component.result())).toEqual([
      { id: 1, 'm.a': 'alpha', 'm.b': true },
    ]);
  });
});
