import type { WritableSignal } from '@angular/core';

/**
 * Copies text to the system clipboard and toggles a boolean copied signal for a short duration.
 */
export function copyWithSignal(
  text: string,
  copiedSignal: WritableSignal<boolean>,
  durationMs = 2000,
): void {
  if (!text) return;
  try {
    void navigator?.clipboard?.writeText?.(text)?.catch(() => undefined);
  } catch {
    // Ignore clipboard unavailability in restricted or test contexts.
  }
  copiedSignal.set(true);
  setTimeout(() => copiedSignal.set(false), durationMs);
}

/**
 * Copies text to the system clipboard and tracks the copied item key in a nullable string signal.
 */
export function copyWithKeySignal(
  text: string,
  key: string,
  copiedKeySignal: WritableSignal<string | null>,
  durationMs = 2000,
): void {
  if (!text) return;
  try {
    void navigator?.clipboard?.writeText?.(text)?.catch(() => undefined);
  } catch {
    // Ignore clipboard unavailability in restricted or test contexts.
  }
  copiedKeySignal.set(key);
  setTimeout(() => {
    if (copiedKeySignal() === key) {
      copiedKeySignal.set(null);
    }
  }, durationMs);
}

/**
 * Triggers a client-side file download from text content.
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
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
