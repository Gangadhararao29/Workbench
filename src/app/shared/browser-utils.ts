import type { WritableSignal } from '@angular/core';

const copyFeedbackTimers = new WeakMap<object, ReturnType<typeof setTimeout>>();

/**
 * Copies text using the Clipboard API with a legacy browser fallback.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission failures may still allow the legacy copy fallback.
  }

  if (typeof document === 'undefined' || !document.body || !document.execCommand) {
    return false;
  }

  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';

  try {
    document.body.append(field);
    field.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    try {
      previousFocus?.focus?.({ preventScroll: true });
    } catch {
      // The copy result should not depend on restoring a previously focused element.
    }
  }
}

/**
 * Copies text to the system clipboard and toggles a boolean copied signal for a short duration.
 */
export async function copyWithSignal(
  text: string,
  copiedSignal: WritableSignal<boolean>,
  durationMs = 2000,
): Promise<boolean> {
  copiedSignal.set(false);
  if (!(await copyTextToClipboard(text))) return false;
  copiedSignal.set(true);
  resetCopyFeedbackTimer(copiedSignal, durationMs, () => copiedSignal.set(false));
  return true;
}

/**
 * Copies text to the system clipboard and tracks the copied item key in a nullable string signal.
 */
export async function copyWithKeySignal(
  text: string,
  key: string,
  copiedKeySignal: WritableSignal<string | null>,
  durationMs = 2000,
): Promise<boolean> {
  copiedKeySignal.set(null);
  if (!(await copyTextToClipboard(text))) return false;
  copiedKeySignal.set(key);
  resetCopyFeedbackTimer(copiedKeySignal, durationMs, () => {
    if (copiedKeySignal() === key) {
      copiedKeySignal.set(null);
    }
  });
  return true;
}

function resetCopyFeedbackTimer(
  signal: object,
  durationMs: number,
  reset: () => void,
): void {
  const existingTimer = copyFeedbackTimers.get(signal);
  if (existingTimer !== undefined) clearTimeout(existingTimer);

  const timer = setTimeout(() => {
    copyFeedbackTimers.delete(signal);
    reset();
  }, durationMs);
  copyFeedbackTimers.set(signal, timer);
}

/**
 * Triggers a client-side file download from text content.
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  downloadBlobFile(new Blob([content], { type: mimeType }), filename);
}

/**
 * Triggers a client-side file download from a Blob.
 */
export function downloadBlobFile(blob: Blob, filename: string): void {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/**
 * Formats a byte count into a human-readable B / KB / MB string.
 */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
