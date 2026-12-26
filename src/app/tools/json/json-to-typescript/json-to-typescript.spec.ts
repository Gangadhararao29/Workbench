import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { JsonToTypescript } from './json-to-typescript';

describe('JsonToTypescript', () => {
  let fixture: ComponentFixture<JsonToTypescript>;
  let component: JsonToTypescript;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [JsonToTypescript],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const inst = instanceService.open('json-to-typescript');

    fixture = TestBed.createComponent(JsonToTypescript);
    component = fixture.componentInstance;
    component.instanceId = inst.id;
    fixture.detectChanges();
  });

  it('converts valid JSON objects and rejects primitive roots or invalid JSON cleanly', async () => {
    component.onInputChange('{"id":1,"title":"Test"}');
    await component.convert();
    expect(component.result()).toContain('export interface Root');

    component.onInputChange('"just-a-string"');
    await component.convert();
    expect(component.result()).toContain('must be an object or array');

    component.onInputChange('{bad json}');
    await component.convert();
    expect(component.result()).toContain('Invalid JSON:');
  });

  it('does not apply a conversion result after its input has changed', async () => {
    component.onInputChange('{"stale":true}');
    const conversion = component.convert();
    component.onInputChange('{"current":true}');
    await conversion;

    expect(component.result()).toBe('');
  });
});
