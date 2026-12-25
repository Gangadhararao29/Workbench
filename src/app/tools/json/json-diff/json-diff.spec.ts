import { ComponentFixture, TestBed } from '@angular/core/testing';
import { JsonDiff } from './json-diff';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('JsonDiff', () => {
  let component: JsonDiff;
  let fixture: ComponentFixture<JsonDiff>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [JsonDiff],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('json-diff');
    fixture = TestBed.createComponent(JsonDiff);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create and compare initial inputs', () => {
    expect(component).toBeTruthy();
    expect(component.viewMode()).toBe('visual');
    expect(component.changeCount()).toBeGreaterThan(0);
  });

  it('renders JSON A and JSON B input editors in both visual and semantic modes', () => {
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelectorAll('.inputs-grid app-code-editor').length).toBe(2);
    expect(el.querySelector('.diff-result-field app-diff-editor')).toBeTruthy();
    expect(el.querySelector('.diff-result-field app-code-editor')).toBeNull();
    expect(el.querySelector('.diff-result-header')?.textContent).toContain('Visual Differences');
    expect(el.querySelector('.diff-result-header .diff-badge')?.textContent).toContain('difference');

    component.setViewMode('semantic');
    fixture.detectChanges();

    expect(el.querySelectorAll('.inputs-grid app-code-editor').length).toBe(2);
    expect(el.querySelector('.diff-result-field app-diff-editor')).toBeNull();
    expect(el.querySelector('.diff-result-field app-code-editor')).toBeTruthy();
    expect(el.querySelector('.diff-result-header')?.textContent).toContain('Semantic Differences');
  });

  it('places Inline and Side-by-Side controls in the differences header only during visual mode', () => {
    const el: HTMLElement = fixture.nativeElement;
    const headerLayoutButtons = () =>
      Array.from(el.querySelectorAll('.diff-result-header .seg-btn')).map((btn) =>
        btn.querySelector('span')?.textContent?.trim(),
      );

    expect(headerLayoutButtons()).toEqual(['Inline', 'Side-by-Side']);
    expect(el.querySelector('.toolbar-row .diff-badge')).toBeNull();

    component.setSideBySide(false);
    fixture.detectChanges();
    expect(component.renderSideBySide()).toBe(false);

    component.setViewMode('semantic');
    fixture.detectChanges();
    expect(headerLayoutButtons()).toEqual([]);
    expect(el.querySelector('.diff-result-header .inline-check')).toBeNull();
  });

  it('toggles whitespace diff only in visual mode and optimizes formatAndSort', () => {
    const el: HTMLElement = fixture.nativeElement;
    component.setIgnoreTrimWhitespace(false);
    fixture.detectChanges();

    const wsCheckbox = el.querySelector(
      '.diff-result-header .inline-check input[type="checkbox"]',
    ) as HTMLInputElement | null;
    expect(wsCheckbox).toBeTruthy();
    expect(wsCheckbox!.checked).toBe(true);

    wsCheckbox!.click();
    fixture.detectChanges();
    expect(component.ignoreTrimWhitespace()).toBe(true);

    component.onLeftChange('{"b":1,"a":2}');
    component.onRightChange('{"a":2,"b":1}');
    component.formatAndSort();
    fixture.detectChanges();

    expect(component.left()).toBe('{\n  "a": 2,\n  "b": 1\n}');
    expect(component.right()).toBe('{\n  "a": 2,\n  "b": 1\n}');
    expect(component.isIdentical()).toBe(true);
    expect(component.changeCount()).toBe(0);
  });

  it('updates compared outputs when compare is triggered', () => {
    component.onLeftChange('{"a":1}');
    component.onRightChange('{"a":2}');
    component.compare();
    fixture.detectChanges();

    expect(component.comparedLeft()).toBe('{"a":1}');
    expect(component.comparedRight()).toBe('{"a":2}');
    expect(component.changeCount()).toBe(1);
    expect(component.isIdentical()).toBe(false);
  });

  it('provides a horizontal dragbar to resize inputs and result height', () => {
    const el: HTMLElement = fixture.nativeElement;
    const resizer = el.querySelector('.split-resizer') as HTMLElement | null;
    expect(resizer).toBeTruthy();
    expect(component.inputsHeight()).toBeNull();

    resizer!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    fixture.detectChanges();
    expect(component.inputsHeight()).toBe(166);

    resizer!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    fixture.detectChanges();
    expect(component.inputsHeight()).toBe(190);
  });
});
