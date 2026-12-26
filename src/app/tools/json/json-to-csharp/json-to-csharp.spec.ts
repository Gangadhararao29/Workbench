import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { JsonToCsharp } from './json-to-csharp';

describe('JsonToCsharp', () => {
  let fixture: ComponentFixture<JsonToCsharp>;
  let component: JsonToCsharp;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [JsonToCsharp],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const inst = instanceService.open('json-to-csharp');

    fixture = TestBed.createComponent(JsonToCsharp);
    component = fixture.componentInstance;
    component.instanceId = inst.id;
    fixture.detectChanges();
  });

  it('converts valid JSON to C# classes by default and reports invalid JSON cleanly', async () => {
    expect(component.outputMode()).toBe('schema');

    component.onInputChange('{"id":1,"name":"Ada"}');
    await component.convert();
    expect(component.result()).toContain('namespace Workbench.Models');
    expect(component.result()).toContain('class Root');

    component.onInputChange('{"broken":');
    await component.convert();
    expect(component.result()).toContain('Invalid JSON:');
  }, 15_000);

  it('supports switching outputMode to data and both', async () => {
    component.onInputChange('[{"id":1,"name":"John"},{"id":2,"name":"David"}]');
    component.setOutputMode('data');
    await component.convert();
    expect(component.result()).toContain('var roots = new List<Root>');
    expect(component.result()).toContain('Name = "John"');
    expect(component.result()).not.toContain('namespace Workbench.Models');

    component.setOutputMode('both');
    await component.convert();
    expect(component.result()).toContain('var roots = new List<Root>');
    expect(component.result()).toContain('public partial class Root');
  });
});
