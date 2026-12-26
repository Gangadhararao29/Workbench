import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { vi } from 'vitest';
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

  it('rejects oversized files before reading them', () => {
    const file = new File([], 'large.bin');
    Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 });
    const input = { files: [file], value: 'large.bin' } as unknown as HTMLInputElement;

    component.onFileSelected({ target: input } as unknown as Event);

    expect(component.fileError()).toBe('Choose a file that is 10 MB or smaller.');
    expect(input.value).toBe('');
  });

  it('loads selected files as Base64 output without persisting their contents as input', async () => {
    const file = new File(['file content'], 'sample.txt');
    const input = { files: [file], value: 'sample.txt' } as unknown as HTMLInputElement;
    class ImmediateFileReader {
      result: string | ArrayBuffer | null = null;
      onload: ((this: FileReader, event: ProgressEvent<FileReader>) => unknown) | null = null;
      onerror: ((this: FileReader, event: ProgressEvent<FileReader>) => unknown) | null = null;

      abort(): void {}

      readAsDataURL(): void {
        this.result = 'data:application/octet-stream;base64,ZmlsZSBjb250ZW50';
        this.onload?.call(
          this as unknown as FileReader,
          new ProgressEvent('load') as ProgressEvent<FileReader>,
        );
      }
    }

    vi.stubGlobal('FileReader', ImmediateFileReader);
    try {
      component.onFileSelected({ target: input } as unknown as Event);
      fixture.detectChanges();

      expect(component.action()).toBe('encode');
      expect(component.inputText()).toBe('');
      expect(component.result().output).toBe('ZmlsZSBjb250ZW50');
      expect(instanceService.getState(component.instanceId)?.input['inputText']).toBe('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('provides an accessible label for both conversion panes and selected direction', () => {
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll(
      '.direction-btn',
    ) as NodeListOf<HTMLButtonElement>;

    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(fixture.nativeElement.querySelector('[aria-label="Base64 input"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Base64 output"]')).not.toBeNull();
  });
});
