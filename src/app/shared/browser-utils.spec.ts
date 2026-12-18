import { signal } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  copyTextToClipboard,
  copyWithSignal,
  downloadTextFile,
} from './browser-utils';

describe('browser-utils', () => {
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const execCommandDescriptor = Object.getOwnPropertyDescriptor(document, 'execCommand');

  afterEach(() => {
    if (clipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }

    if (execCommandDescriptor) {
      Object.defineProperty(document, 'execCommand', execCommandDescriptor);
    } else {
      Reflect.deleteProperty(document, 'execCommand');
    }

    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('uses the Clipboard API when available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    await expect(copyTextToClipboard('example')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('example');
  });

  it('falls back to execCommand when the Clipboard API is rejected', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('permission denied'));
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    });

    await expect(copyTextToClipboard('example')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('does not report copy success when both clipboard methods fail', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('permission denied'));
    const execCommand = vi.fn().mockReturnValue(false);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    });
    const copied = signal(true);

    await expect(copyWithSignal('example', copied)).resolves.toBe(false);
    expect(copied()).toBe(false);
  });

  it('keeps copy feedback active for the full duration after repeated copies', async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    const copied = signal(false);

    await copyWithSignal('first', copied, 1000);
    vi.advanceTimersByTime(600);
    await copyWithSignal('second', copied, 1000);
    vi.advanceTimersByTime(500);
    expect(copied()).toBe(true);
    vi.advanceTimersByTime(500);
    expect(copied()).toBe(false);
  });

  it('defers object URL cleanup until after the download click', () => {
    vi.useFakeTimers();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:download');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    downloadTextFile('example', 'example.txt');

    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:download');
  });
});
