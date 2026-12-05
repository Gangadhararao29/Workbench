import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OpenapiInspector } from './openapi-inspector';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('OpenapiInspector', () => {
  let component: OpenapiInspector;
  let fixture: ComponentFixture<OpenapiInspector>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OpenapiInspector],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('openapi-inspector');
    fixture = TestBed.createComponent(OpenapiInspector);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture?.destroy();
  });

  it('inspects sample OpenAPI spec and supports integrated diff workflow', () => {
    expect(component.inspection()?.title).toBe('Petstore API');
    expect(component.inspection()?.endpoints.length).toBeGreaterThan(0);

    component.activeTab.set('diff');
    component.loadSampleCompare();
    fixture.detectChanges();

    const diff = component.diffAnalysis();
    expect(diff.error).toBeNull();
    expect(diff.result?.breakingCount).toBeGreaterThan(0);
    expect(component.filteredDiffChanges().length).toBeGreaterThan(0);
  });

  it('reports clear error for invalid OpenAPI specs', () => {
    component.input.set('{"notOpenApi": true}');
    component.inspect();
    expect(component.inspection()).toBeNull();
    expect(component.error()).toContain('Missing "openapi" (3.x) or "swagger" (2.0)');
  });
});
