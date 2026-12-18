import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OptionsPanel } from './options-panel';

describe('OptionsPanel', () => {
  let component: OptionsPanel;
  let fixture: ComponentFixture<OptionsPanel>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OptionsPanel],
    }).compileComponents();

    fixture = TestBed.createComponent(OptionsPanel);
    component = fixture.componentInstance;
    component.instance = {
      id: 'test-inst-1',
      toolType: 'sql-formatter',
      label: 'SQL Formatter 1',
      groupId: 'sql',
      config: {},
      state: {
        input: {},
        output: {},
        options: { uppercaseKeywords: true },
      },
    };
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders json-to-csv options grouped under JSON -> CSV and CSV -> JSON headers', async () => {
    component.instance = {
      id: 'test-inst-csv',
      toolType: 'json-to-csv',
      label: 'JSON ↔ CSV 1',
      groupId: 'json',
      config: {},
      state: {
        input: {},
        output: {},
        options: {
          delimiter: ',',
          includeHeader: true,
          flattenNested: true,
          escapeFormula: false,
          hasHeader: true,
          unflattenNested: true,
          inferTypes: true,
          trimFields: false,
          indent: '2 spaces',
          sortKeys: false,
          compactJson: false,
        },
      },
    };
    fixture.detectChanges();
    await fixture.whenStable();

    const headings = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.options-section-title'),
    ).map((el) => el.textContent?.trim());
    expect(headings).toEqual(['JSON → CSV', 'CSV → JSON']);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Unflatten nested objects',
    );
  });
});
