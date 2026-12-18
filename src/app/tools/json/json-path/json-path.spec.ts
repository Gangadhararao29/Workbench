import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { JsonPath } from './json-path';

describe('JsonPath', () => {
  let fixture: ComponentFixture<JsonPath>;
  let component: JsonPath;
  let instanceService: InstanceService;
  let instanceId: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [JsonPath],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const created = instanceService.open('json-path');
    instanceId = created.id;

    fixture = TestBed.createComponent(JsonPath);
    component = fixture.componentInstance;
    component.instanceId = instanceId;
    fixture.detectChanges();
  });

  it('evaluates the default JSONPath and populates match summary', () => {
    expect(component.errorMsg()).toBe('');
    expect(component.matchSummary()).toContain('match');
    expect(component.result().length).toBeGreaterThan(0);
  });

  it('switches between value, path, and pointer output modes', () => {
    component.onInputChange('{"users":[{"name":"Ada"},{"name":"Grace"}]}');
    component.onPathChange('$.users[*].name');
    component.setResultType('path');
    expect(component.result()).toContain("$['users'][0]['name']");

    component.setResultType('pointer');
    expect(component.result()).toContain('/users/0/name');
  });

  it('surfaces JSON parse location on invalid input and clears cleanly', () => {
    component.onInputChange('{"users": [}');
    component.onPathChange('$.users');
    component.evaluate();
    expect(component.matchSummary()).toBe('Error');
    expect(component.errorMsg()).toContain('line');

    component.clearPath();
    expect(component.path()).toBe('');
    expect(component.result()).toBe('');
    expect(component.errorMsg()).toBe('');
  });
});
