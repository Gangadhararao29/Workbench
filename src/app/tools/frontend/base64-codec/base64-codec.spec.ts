import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { InstanceService } from '../../../core/tool/tool-instance';
import { Base64Codec } from './base64-codec';

describe('Base64Codec', () => {
  let component: Base64Codec;
  let fixture: ComponentFixture<Base64Codec>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Base64Codec] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    const instance = instanceService.open('base64-codec');
    fixture = TestBed.createComponent(Base64Codec);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();
  });

  it('swaps input and output when clicking the swap button', () => {
    component.inputText.set('hello world');
    expect(component.result().output).toBe('aGVsbG8gd29ybGQ=');

    component.swap();
    expect(component.action()).toBe('decode');
    expect(component.inputText()).toBe('aGVsbG8gd29ybGQ=');
    expect(component.result().output).toBe('hello world');
  });

  it('swaps input and output when switching direction via the direction buttons', () => {
    component.inputText.set('hello world');
    fixture.detectChanges();

    const buttons = fixture.debugElement.queryAll(By.css('.direction-btn'));
    buttons[1].triggerEventHandler('click', null);
    fixture.detectChanges();

    expect(component.action()).toBe('decode');
    expect(component.inputText()).toBe('aGVsbG8gd29ybGQ=');
    expect(component.result().output).toBe('hello world');

    // Clicking the active direction button again does not re-swap or alter input.
    buttons[1].triggerEventHandler('click', null);
    fixture.detectChanges();
    expect(component.action()).toBe('decode');
    expect(component.inputText()).toBe('aGVsbG8gd29ybGQ=');
  });

  it('preserves input when switching away from an invalid Base64 error state', () => {
    component.setAction('decode');
    component.inputText.set('!not-base64!');
    expect(component.result().error).toBeTruthy();

    component.setAction('encode');
    expect(component.action()).toBe('encode');
    expect(component.inputText()).toBe('!not-base64!');
    expect(component.result().output).toBeTruthy();
  });
});
