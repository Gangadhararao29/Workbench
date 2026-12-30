import { ComponentFixture, TestBed } from '@angular/core/testing';
import { JsonFormatter } from './json-formatter';
import { InstanceService } from '../../../core/tool/tool-instance';
import { AppDataService } from '../../../core/app-data.service';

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

  it('minimizes input to a pinned side tab and reopens without changing persisted state', () => {
    const instance = instanceService.open('json-formatter');
    instanceService.updateState(instance.id, {
      input: { document: '{"ok":true}' },
      output: { document: '' },
      options: { indent: '2 spaces', sortKeys: false },
    });
    component.instanceId = instance.id;
    component.ngOnInit();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const minimizeBtn = host.querySelector(
      'button[aria-label="Minimize JSON input"]',
    ) as HTMLButtonElement | null;
    expect(minimizeBtn).toBeTruthy();

    minimizeBtn?.click();
    fixture.detectChanges();

    expect(component.inputCollapsed()).toBe(true);
    expect(host.querySelector('.wb-split')?.classList.contains('wb-split--input-collapsed')).toBe(
      true,
    );
    expect(host.querySelector('section.wb-pane--pinned')).toBeTruthy();
    expect(host.querySelector('app-code-editor[ariaLabel="JSON input"]')).toBeTruthy();
    expect(instanceService.getState(instance.id)?.options).toEqual({
      indent: '2 spaces',
      sortKeys: false,
    });

    const expandBtn = host.querySelector(
      'button[aria-label="Expand JSON input"]',
    ) as HTMLButtonElement | null;
    expect(expandBtn).toBeTruthy();
    expandBtn?.click();
    fixture.detectChanges();

    expect(component.inputCollapsed()).toBe(false);
    expect(host.querySelector('.wb-pinned-tab')).toBeNull();
  });

  it('shows error indicator on pinned tab and Open input action in empty tree view', () => {
    const instance = instanceService.open('json-formatter');
    instanceService.updateState(instance.id, {
      input: { document: '{bad json' },
      output: { document: '' },
      options: { indent: '2 spaces', sortKeys: false },
    });
    component.instanceId = instance.id;
    component.ngOnInit();
    component.viewMode.set('tree');
    component.inputCollapsed.set(true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.wb-pinned-tab--error')).toBeTruthy();
    expect(host.querySelector('.wb-pinned-tab-dot')).toBeTruthy();
    expect(host.querySelector('.tree-empty')?.textContent).toContain('Input is minimized.');

    const openBtn = host.querySelector('.tree-empty button') as HTMLButtonElement | null;
    openBtn?.click();
    fixture.detectChanges();

    expect(component.inputCollapsed()).toBe(false);
  });

  it('matches tree pane background to Monaco editor background in dark themes only', () => {
    const appData = TestBed.inject(AppDataService);
    const instance = instanceService.open('json-formatter');
    component.instanceId = instance.id;
    component.ngOnInit();
    component.viewMode.set('tree');

    appData.setThemeMode('light');
    fixture.detectChanges();
    expect(component.treeBackground()).toBeNull();

    appData.setThemeMode('dark');
    fixture.detectChanges();
    expect(component.treeBackground()).toBe('#1e1e1e');

    appData.setDarkBackgroundColor('#16243a');
    fixture.detectChanges();
    expect(component.treeBackground()).toBe(appData.computedTheme().monacoColors['editor.background']);
  });
});
