import { ComponentFixture, TestBed } from '@angular/core/testing';
import { JsonFormatter } from './json-formatter';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('JsonFormatter', () => {
  let component: JsonFormatter;
  let fixture: ComponentFixture<JsonFormatter>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [JsonFormatter],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    fixture = TestBed.createComponent(JsonFormatter);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('formats restored input on initialization using saved options', () => {
    const instance = instanceService.open('json-formatter');
    instanceService.updateState(instance.id, {
      input: { document: '{"b":1,"a":2}' },
      output: { document: '' },
      options: { indent: '4 spaces', sortKeys: true },
    });
    component.instanceId = instance.id;

    component.ngOnInit();

    expect(component.result()).toBe(JSON.stringify({ a: 2, b: 1 }, null, 4));
  });

  it('restores saved editor input and persists subsequent edits', () => {
    const instance = instanceService.open('json-formatter');
    instanceService.updateState(instance.id, {
      input: { document: '{"restored":true}' },
      output: { document: '' },
      options: { indent: '2 spaces', sortKeys: false },
    });
    component.instanceId = instance.id;
    component.ngOnInit();

    expect(component.input()).toBe('{"restored":true}');

    component.onInputChange('{"updated":true}');
    expect(instanceService.getState(instance.id)).toEqual({
      input: { document: '{"updated":true}' },
      output: { document: '{\n  "restored": true\n}' },
      options: { indent: '2 spaces', sortKeys: false },
    });
  });

  it('builds interactive tree nodes and expands nested JSON paths', () => {
    const instance = instanceService.open('json-formatter');
    instanceService.updateState(instance.id, {
      input: { document: '{"user":{"name":"Ada"}}' },
      output: { document: '' },
      options: { indent: '2 spaces', sortKeys: false },
    });
    component.instanceId = instance.id;
    component.ngOnInit();

    component.viewMode.set('tree');
    component.expandAllTopLevel();
    expect(component.visibleTreeNodes().some((n) => n.path === '$.user.name')).toBe(true);
  });

  it('shows null as a valid JSON tree root', () => {
    const instance = instanceService.open('json-formatter');
    instanceService.updateState(instance.id, {
      input: { document: 'null' },
      output: { document: '' },
      options: { indent: '2 spaces', sortKeys: false },
    });
    component.instanceId = instance.id;
    component.ngOnInit();
    component.viewMode.set('tree');

    expect(component.visibleTreeNodes()).toMatchObject([
      { key: '$', path: '$', type: 'null', preview: 'null' },
    ]);
  });

  it('escapes special property names in copied tree JSONPaths', () => {
    const instance = instanceService.open('json-formatter');
    instanceService.updateState(instance.id, {
      input: { document: JSON.stringify({ "a'b\\c": 1 }) },
      output: { document: '' },
      options: { indent: '2 spaces', sortKeys: false },
    });
    component.instanceId = instance.id;
    component.ngOnInit();
    component.viewMode.set('tree');
    component.expandAllTopLevel();

    expect(component.visibleTreeNodes().find((node) => node.key === "a'b\\c")?.path).toBe(
      "$['a\\'b\\\\c']",
    );
  });
});
