import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CommandPalette } from './command-palette';

describe('CommandPalette', () => {
  let component: CommandPalette;
  let fixture: ComponentFixture<CommandPalette>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommandPalette],
    }).compileComponents();

    fixture = TestBed.createComponent(CommandPalette);
    component = fixture.componentInstance;
    component.open = true;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('executes active item on Enter from search input, but not from focused buttons', () => {
    // Enter while focused on clear button must not trigger the highlighted item
    component.query.set('json');
    fixture.detectChanges();
    const clearBtn = fixture.nativeElement.querySelector('.palette-clear-btn') as HTMLButtonElement;
    expect(clearBtn).toBeTruthy();

    const activeOnClear = component.items()[0];
    const clearExecSpy = vi.spyOn(activeOnClear, 'execute').mockImplementation(() => {});
    const clearEnter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    Object.defineProperty(clearEnter, 'target', { value: clearBtn });
    component.onDocumentKeydown(clearEnter);
    expect(clearEnter.defaultPrevented).toBe(false);
    expect(clearExecSpy).not.toHaveBeenCalled();

    // Enter while focused on a palette item button must let native button click handle it
    const itemBtn = fixture.nativeElement.querySelector('.palette-item') as HTMLButtonElement;
    const itemEnter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    Object.defineProperty(itemEnter, 'target', { value: itemBtn });
    component.onDocumentKeydown(itemEnter);
    expect(itemEnter.defaultPrevented).toBe(false);
    expect(clearExecSpy).not.toHaveBeenCalled();

    // Enter from search input runs the highlighted item
    component.query.set('');
    fixture.detectChanges();
    const freshFirstItem = component.items()[0];
    const execSpy = vi.spyOn(freshFirstItem, 'execute').mockImplementation(() => {});
    const searchInput = fixture.nativeElement.querySelector('.palette-input') as HTMLInputElement;
    const inputEnter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    Object.defineProperty(inputEnter, 'target', { value: searchInput });
    component.onDocumentKeydown(inputEnter);
    expect(inputEnter.defaultPrevented).toBe(true);
    expect(execSpy).toHaveBeenCalledTimes(1);
  });

  it('opens shortcuts dialog when ? is pressed on an empty query only', () => {
    const closedSpy = vi.spyOn(component.closed, 'emit');
    const shortcutsSpy = vi.spyOn(component.openShortcutsRequested, 'emit');

    component.query.set('http');
    const typedQuestion = new KeyboardEvent('keydown', {
      key: '?',
      shiftKey: true,
      cancelable: true,
    });
    component.onDocumentKeydown(typedQuestion);
    expect(typedQuestion.defaultPrevented).toBe(false);
    expect(shortcutsSpy).not.toHaveBeenCalled();

    component.query.set('');
    const shortcutQuestion = new KeyboardEvent('keydown', {
      key: '?',
      shiftKey: true,
      cancelable: true,
    });
    component.onDocumentKeydown(shortcutQuestion);
    expect(shortcutQuestion.defaultPrevented).toBe(true);
    expect(closedSpy).toHaveBeenCalledTimes(1);
    expect(shortcutsSpy).toHaveBeenCalledTimes(1);
  });
});
