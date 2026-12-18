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

  it('inspects sample OpenAPI spec and switches between inspector tabs', () => {
    expect(component.inspection()?.title).toBe('Petstore API');
    expect(component.inspection()?.endpoints.length).toBeGreaterThan(0);
    expect(component.inspection()?.schemas.length).toBeGreaterThan(0);

    component.activeTab.set('schemas');
    fixture.detectChanges();
    expect(component.activeTab()).toBe('schemas');

    component.activeTab.set('overview');
    fixture.detectChanges();
    expect(component.activeTab()).toBe('overview');
  });

  it('reports clear error for invalid OpenAPI specs', () => {
    component.input.set('{"notOpenApi": true}');
    component.inspect();
    expect(component.inspection()).toBeNull();
    expect(component.error()).toContain('Missing "openapi" (3.x) or "swagger" (2.0)');
  });
});
