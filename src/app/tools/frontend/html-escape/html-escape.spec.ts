import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { InstanceService } from '../../../core/tool/tool-instance';
import { HtmlEscape } from './html-escape';

describe('HtmlEscape', () => {
  let component: HtmlEscape;
  let fixture: ComponentFixture<HtmlEscape>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HtmlEscape] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    const instance = instanceService.open('html-escape');
    fixture = TestBed.createComponent(HtmlEscape);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();
  });

  it('swaps input and output when clicking the swap button', () => {
    component.inputText.set('<div class="a">Tom & Jerry</div>');
    expect(component.outputText()).toBe('&lt;div class=&quot;a&quot;&gt;Tom &amp; Jerry&lt;/div&gt;');

    component.swap();
    expect(component.action()).toBe('unescape');
    expect(component.inputText()).toBe('&lt;div class=&quot;a&quot;&gt;Tom &amp; Jerry&lt;/div&gt;');
    expect(component.outputText()).toBe('<div class="a">Tom & Jerry</div>');
  });

  it('swaps input and output when switching direction via the direction buttons', () => {
    component.inputText.set('<div class="a">Tom & Jerry</div>');
    fixture.detectChanges();

    const buttons = fixture.debugElement.queryAll(By.css('.direction-btn'));
    buttons[1].triggerEventHandler('click', null);
    fixture.detectChanges();

    expect(component.action()).toBe('unescape');
    expect(component.inputText()).toBe('&lt;div class=&quot;a&quot;&gt;Tom &amp; Jerry&lt;/div&gt;');
    expect(component.outputText()).toBe('<div class="a">Tom & Jerry</div>');

    buttons[1].triggerEventHandler('click', null);
    fixture.detectChanges();
    expect(component.action()).toBe('unescape');
    expect(component.inputText()).toBe('&lt;div class=&quot;a&quot;&gt;Tom &amp; Jerry&lt;/div&gt;');
  });

  it('exposes conversion direction and pane names to assistive technology', () => {
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll(
      '.direction-btn',
    ) as NodeListOf<HTMLButtonElement>;

    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(fixture.nativeElement.querySelector('[aria-label="HTML escape input"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="HTML escape output"]')).not.toBeNull();
  });
});
