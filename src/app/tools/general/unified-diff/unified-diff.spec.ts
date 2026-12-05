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
});
