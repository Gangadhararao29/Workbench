import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { InstanceService } from '../../../core/tool/tool-instance';
import { UrlEncoder } from './url-encoder';

describe('UrlEncoder', () => {
  let component: UrlEncoder;
  let fixture: ComponentFixture<UrlEncoder>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [UrlEncoder] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    const instance = instanceService.open('url-encoder');
    fixture = TestBed.createComponent(UrlEncoder);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();
  });

  it('swaps input and output when clicking the swap button', () => {
    component.inputText.set('hello world&a=1');
    expect(component.result().output).toBe('hello%20world%26a%3D1');

    component.swap();
    expect(component.action()).toBe('decode');
    expect(component.inputText()).toBe('hello%20world%26a%3D1');
    expect(component.result().output).toBe('hello world&a=1');
  });

  it('swaps input and output when switching direction via the direction buttons', () => {
    component.inputText.set('hello world&a=1');
    fixture.detectChanges();

    const buttons = fixture.debugElement.queryAll(By.css('.direction-btn'));
    buttons[1].triggerEventHandler('click', null);
    fixture.detectChanges();

    expect(component.action()).toBe('decode');
    expect(component.inputText()).toBe('hello%20world%26a%3D1');
    expect(component.result().output).toBe('hello world&a=1');

    buttons[1].triggerEventHandler('click', null);
    fixture.detectChanges();
    expect(component.action()).toBe('decode');
    expect(component.inputText()).toBe('hello%20world%26a%3D1');
  });

  it('exposes conversion direction and pane names to assistive technology', () => {
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll(
      '.direction-btn',
    ) as NodeListOf<HTMLButtonElement>;

    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(fixture.nativeElement.querySelector('[aria-label="URL encoder input"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="URL encoder output"]')).not.toBeNull();
  });
});
