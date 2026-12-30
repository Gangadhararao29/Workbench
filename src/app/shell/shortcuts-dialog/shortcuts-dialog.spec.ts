import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ShortcutsDialog } from './shortcuts-dialog';

describe('ShortcutsDialog', () => {
  let component: ShortcutsDialog;
  let fixture: ComponentFixture<ShortcutsDialog>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShortcutsDialog],
    }).compileComponents();

    fixture = TestBed.createComponent(ShortcutsDialog);
    component = fixture.componentInstance;
    component.open = true;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('traps Tab and Shift+Tab focus inside the dialog', () => {
    const closeBtn = fixture.nativeElement.querySelector('.shortcuts-close-btn') as HTMLButtonElement;
    expect(closeBtn).toBeTruthy();

    closeBtn.focus();
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    component.onKeydown(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    const shiftTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      cancelable: true,
    });
    component.onKeydown(shiftTabEvent);
    expect(shiftTabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    try {
      outside.focus();
      const escapedTab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
      component.onKeydown(escapedTab);
      expect(escapedTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(closeBtn);
    } finally {
      outside.remove();
    }
  });

  it('closes on Escape when open', () => {
    const closedSpy = vi.spyOn(component.closed, 'emit');
    const esc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    component.onKeydown(esc);
    expect(esc.defaultPrevented).toBe(true);
    expect(closedSpy).toHaveBeenCalledTimes(1);
  });
});
