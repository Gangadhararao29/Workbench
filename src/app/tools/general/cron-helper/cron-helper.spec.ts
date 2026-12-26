import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { CronHelper } from './cron-helper';

describe('CronHelper', () => {
  let fixture: ComponentFixture<CronHelper>;
  let component: CronHelper;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CronHelper],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const inst = instanceService.open('cron-helper');

    fixture = TestBed.createComponent(CronHelper);
    component = fixture.componentInstance;
    component.instanceId = inst.id;
    fixture.detectChanges();
  });

  it('evaluates 5-field UNIX and 6-field NCrontab expressions and reports invalid syntax', () => {
    component.setFormat('unix5');
    component.expression.set('*/15 * * * *');
    expect(component.evaluation().valid).toBe(true);
    expect(component.evaluation().fields.length).toBe(5);

    component.expression.set('invalid cron');
    expect(component.evaluation().valid).toBe(false);
    expect(component.evaluation().error).toBeTruthy();

    component.setFormat('quartz6');
    component.expression.set('0 */5 * * * *');
    expect(component.evaluation().valid).toBe(true);
    expect(component.evaluation().fields.length).toBe(6);
  });

  it('exposes format selection and expression errors accessibly', () => {
    component.expression.set('invalid');
    fixture.detectChanges();

    const buttons = fixture.nativeElement.querySelectorAll('.seg-btn') as NodeListOf<HTMLButtonElement>;
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(fixture.nativeElement.querySelector('[aria-label="Cron expression"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
  });
});
