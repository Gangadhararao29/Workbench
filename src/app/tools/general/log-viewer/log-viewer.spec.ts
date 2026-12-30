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

  it('persists pasted logs in local tool state', () => {
    const privateLog = '{"message":"session-token=saved-locally"}';
    component.loadRawLogs(privateLog);

    expect(component.rawLogs).toBe(privateLog);
    expect(instanceService.getState(component.instanceId)?.input['rawLogs']).toBe(privateLog);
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

  it('minimizes and expands the raw log source without persisting collapse state', () => {
    const host = fixture.nativeElement as HTMLElement;
    const minimizeBtn = host.querySelector(
      'button[aria-label="Minimize raw log source"]',
    ) as HTMLButtonElement | null;
    expect(minimizeBtn).toBeTruthy();

    minimizeBtn?.click();
    fixture.detectChanges();

    expect(component.sourceCollapsed()).toBe(true);
    expect(host.querySelector('.input-logs-card--collapsed')).toBeTruthy();
    expect(host.querySelector('.source-summary')?.textContent).toContain('lines');
    expect(host.querySelector('textarea[aria-label="Raw log input"]')).toBeTruthy();
    expect(instanceService.getState(component.instanceId)?.options).not.toHaveProperty(
      'sourceCollapsed',
    );

    const expandBtn = host.querySelector(
      'button[aria-label="Expand raw log source"]',
    ) as HTMLButtonElement | null;
    expect(expandBtn).toBeTruthy();
    expandBtn?.click();
    fixture.detectChanges();

    expect(component.sourceCollapsed()).toBe(false);
    expect(host.querySelector('.input-logs-card--collapsed')).toBeNull();
  });

  it('shows an error dot in the collapsed header when log parsing reports an error', () => {
    component.loadRawLogs('x'.repeat(1_000_001));
    component.sourceCollapsed.set(true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.source-error-dot')).toBeTruthy();
  });
});
