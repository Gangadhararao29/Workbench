import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { InstanceService } from '../../../core/tool/tool-instance';
import { GuidGenerator } from './guid-generator';

describe('GuidGenerator component', () => {
  let instanceService: InstanceService;
  let fixture: ComponentFixture<GuidGenerator>;
  let component: GuidGenerator;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GuidGenerator],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    const instance = instanceService.open('guid-generator');
    fixture = TestBed.createComponent(GuidGenerator);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();
  });

  it('auto-generates 5 GUIDs on initial open with no options sidebar', () => {
    expect(component.count).toBe(5);
    expect(component.rawGuids).toHaveLength(5);
    expect(component.result().split('\n')).toHaveLength(5);
  });

  it('re-formats existing generated GUIDs live when casing, hyphens, or wrapper change', () => {
    const initialIds = [...component.rawGuids];
    component.setCasing('upper');
    component.setHyphens(false);
    component.setWrapper('braces');
    fixture.detectChanges();

    expect(component.rawGuids).toEqual(initialIds);
    const lines = component.result().split('\n');
    expect(lines).toHaveLength(5);
    expect(lines[0]).toMatch(/^\{[0-9A-F]{32}\}$/);
  });

  it('resets options back to defaults and regenerates', () => {
    component.setQuickCount(10);
    component.setCasing('upper');
    component.setFormat('json');
    component.reset();
    fixture.detectChanges();

    expect(component.count).toBe(5);
    expect(component.casing).toBe('lower');
    expect(component.format).toBe('plain');
    expect(component.hyphens).toBe(true);
    expect(component.wrapper).toBe('none');
    expect(component.rawGuids).toHaveLength(5);
  });

  it('inspects single GUIDs and batch-converts pasted GUID lists', () => {
    component.setTab('convert');
    component.loadSample('v7');
    fixture.detectChanges();

    const inspected = component.singleParsed();
    expect(inspected?.isValid).toBe(true);
    expect(inspected?.versionNumber).toBe(7);
    expect(component.inspectorRows().length).toBeGreaterThanOrEqual(8);

    component.convertInput.set(
      "IN ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002')",
    );
    component.convertFormat.set('json');
    component.convertCasing.set('upper');
    fixture.detectChanges();

    expect(component.singleParsed()).toBeNull();
    expect(component.batchParsed().guids).toHaveLength(2);
    expect(JSON.parse(component.batchConvertedOutput())).toEqual([
      '00000000-0000-0000-0000-000000000001'.toUpperCase(),
      '00000000-0000-0000-0000-000000000002'.toUpperCase(),
    ]);
  });

  it('discards invalid restored GUIDs instead of reformatting them as generated code', () => {
    const instanceId = component.instanceId;
    fixture.destroy();
    instanceService.updateState(instanceId, {
      input: { rawGuids: ['"); Dangerous(); Guid.Parse("'] },
      output: { result: 'untrusted prior output' },
    });

    fixture = TestBed.createComponent(GuidGenerator);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('instanceId', instanceId);
    fixture.detectChanges();

    expect(component.rawGuids).toHaveLength(5);
    expect(component.rawGuids.every((guid) => /^[0-9a-f-]{36}$/i.test(guid))).toBe(true);
    expect(component.result()).not.toContain('Dangerous');
  });
});
