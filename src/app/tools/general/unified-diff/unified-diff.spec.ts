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
});
