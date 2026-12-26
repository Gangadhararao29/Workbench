import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LogViewer } from './log-viewer';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('LogViewer', () => {
  let component: LogViewer;
  let fixture: ComponentFixture<LogViewer>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [LogViewer] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('log-viewer');
    fixture = TestBed.createComponent(LogViewer);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('keeps pasted logs in memory without persisting them to tool state', () => {
    const privateLog = '{"message":"session-token=do-not-save"}';
    component.loadRawLogs(privateLog);

    expect(component.rawLogs).toBe(privateLog);
    expect(instanceService.getState(component.instanceId)?.input['rawLogs']).toBe('');
  });

  it('rejects oversized log input and avoids parsing it', () => {
    component.loadRawLogs('x'.repeat(1_000_001));

    expect(component.parseError()).toContain('1,000,000-character');
    expect(component.parsedLogs()).toEqual([]);
  });

  it('limits the number of log lines processed in one parse', () => {
    component.loadRawLogs('entry\n'.repeat(10_001));
    component.parseLogs();

    expect(component.parsedLogs()).toHaveLength(10_000);
    expect(component.parseError()).toContain('first 10,000');
  });

  it('allows expanding and collapsing log details from the keyboard', () => {
    const entry = component.parsedLogs()[0];
    const event = (key: string) =>
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

    component.onLogRowKeydown(event(' '), entry);
    expect(component.parsedLogs()[0].expanded).toBe(true);

    component.onLogRowKeydown(event('Enter'), component.parsedLogs()[0]);
    expect(component.parsedLogs()[0].expanded).toBe(false);
  });
});
