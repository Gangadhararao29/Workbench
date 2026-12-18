import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UnifiedDiff } from './unified-diff';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('UnifiedDiff', () => {
  let component: UnifiedDiff;
  let fixture: ComponentFixture<UnifiedDiff>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UnifiedDiff],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('diff');
    fixture = TestBed.createComponent(UnifiedDiff);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture?.destroy();
  });

  it('switches cleanly across Code, JSON, OpenAPI, and SQL Schema modes', () => {
    expect(component.activeMode()).toBe('code');

    component.setMode('json');
    expect(component.jsonDiffAnalysis().changeCount).toBeGreaterThan(0);

    component.setMode('openapi');
    expect(component.openApiDiffAnalysis().result?.breakingCount).toBeGreaterThan(0);

    component.setMode('sql');
    expect(component.sqlDiffResult().tableDiffs.length).toBeGreaterThan(0);
    expect(component.sqlDiffResult().migrationScript).toContain('CREATE TABLE');
  });

  it('swaps left and right inputs for the active mode', () => {
    component.setMode('sql');
    const origSource = component.sqlSourceDdl();
    const origTarget = component.sqlTargetDdl();

    component.swapSides();
    expect(component.sqlSourceDdl()).toBe(origTarget);
    expect(component.sqlTargetDdl()).toBe(origSource);
  });

  it('renders Code A, Code B, and diff comparison section in code mode', () => {
    component.setMode('code');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const labels = Array.from(host.querySelectorAll('.pane-label')).map((el) =>
      el.textContent?.trim(),
    );
    expect(labels).toEqual(['Code A (Original)', 'Code B (Modified)']);
    expect(host.querySelector('.result-section app-diff-editor')).toBeTruthy();

    expect(component.codeIsIdentical()).toBe(false);

    const orig = component.codeOriginal();
    const mod = component.codeModified();
    component.swapSides();
    expect(component.codeOriginal()).toBe(mod);
    expect(component.codeModified()).toBe(orig);

    component.codeModified.set(component.codeOriginal());
    expect(component.codeIsIdentical()).toBe(true);
  });

  it('uses one shared splitter in every mode and disables editor resize handles', () => {
    const host = fixture.nativeElement as HTMLElement;

    for (const mode of ['code', 'json', 'openapi', 'sql'] as const) {
      component.setMode(mode);
      fixture.detectChanges();

      expect(host.querySelectorAll('.workspace-resizer').length).toBe(1);
      expect(host.querySelectorAll('.dual-inputs app-code-editor .resize-handle').length).toBe(0);
    }
  });

  it('resizes the input and result split with the arrow keys', () => {
    const host = fixture.nativeElement as HTMLElement;
    const splitter = host.querySelector('.workspace-resizer') as HTMLElement;

    splitter.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    fixture.detectChanges();
    expect(component.inputsHeight()).toBe(166);

    splitter.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    expect(component.inputsHeight()).toBe(190);
  });

  it('shows whitespace diff and layout toggles in JSON visual view and hides them in semantic view', () => {
    component.setMode('json');
    component.ignoreTrimWhitespace.set(true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const layoutLabels = () =>
      Array.from(host.querySelectorAll('.result-header-actions .seg-btn')).map((btn) =>
        btn.textContent?.trim(),
      );

    expect(layoutLabels()).toEqual(['Side-by-Side', 'Inline']);
    const wsCheckbox = host.querySelector(
      '.result-header-actions .inline-check input[type="checkbox"]',
    ) as HTMLInputElement | null;
    expect(wsCheckbox).toBeTruthy();
    expect(wsCheckbox!.checked).toBe(false);

    wsCheckbox!.click();
    fixture.detectChanges();
    expect(component.ignoreTrimWhitespace()).toBe(false);

    component.jsonViewMode.set('semantic');
    fixture.detectChanges();
    expect(layoutLabels()).toEqual([]);
    expect(host.querySelector('.result-header-actions .inline-check')).toBeNull();
    expect(host.querySelector('.result-header-actions .btn-copy')?.textContent).toContain('Copy Summary');
  });

  it('sorts and formats valid JSON side independently even when the other side is invalid', () => {
    component.setMode('json');
    component.jsonLeft.set('{ invalid json');
    component.jsonRight.set('{"z":1,"a":{"d":4,"b":2}}');
    fixture.detectChanges();

    component.sortAndFormatJsonInputs();
    fixture.detectChanges();

    expect(component.jsonLeft()).toBe('{ invalid json');
    expect(component.jsonRight()).toBe('{\n  "a": {\n    "b": 2,\n    "d": 4\n  },\n  "z": 1\n}');
    expect(component.formatError()).toContain('JSON A');
  });

  it('shows layout and whitespace controls only in visual diff views for OpenAPI and SQL modes', () => {
    const host = fixture.nativeElement as HTMLElement;
    const layoutButtons = () =>
      Array.from(host.querySelectorAll('.result-header-actions [aria-label="Diff layout"] .seg-btn')).map(
        (b) => b.textContent?.trim(),
      );

    component.setMode('openapi');
    fixture.detectChanges();
    expect(layoutButtons()).toEqual([]);
    expect(host.querySelector('.result-header-actions .inline-check')).toBeNull();

    component.openApiView.set('spec-diff');
    fixture.detectChanges();
    expect(layoutButtons()).toEqual(['Side-by-Side', 'Inline']);
    expect(host.querySelector('.result-header-actions .inline-check')).toBeTruthy();

    component.setMode('sql');
    fixture.detectChanges();
    expect(layoutButtons()).toEqual([]);
    expect(host.querySelector('.result-header-actions .inline-check')).toBeNull();

    component.sqlView.set('ddl-diff');
    fixture.detectChanges();
    expect(layoutButtons()).toEqual(['Side-by-Side', 'Inline']);
    expect(host.querySelector('.result-header-actions .inline-check')).toBeTruthy();
    expect(host.querySelector('.result-section app-diff-editor')).toBeTruthy();
  });

  it('formats inputs in Code mode', () => {
    component.setMode('code');
    component.codeLanguage.set('json');
    component.codeOriginal.set('{"b":1,"a":2}');
    component.codeModified.set('{"b":1,"a":3}');
    component.formatCodeInputs();
    expect(component.codeOriginal()).toBe('{\n  "b": 1,\n  "a": 2\n}');
    expect(component.formatError()).toBeNull();
  });
});
