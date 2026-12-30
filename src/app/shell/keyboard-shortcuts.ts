export type GlobalShortcutId =
  | 'palette'
  | 'toggleSidebar'
  | 'toggleOptions'
  | 'toggleTheme'
  | 'goHome'
  | 'showShortcuts';

export interface GlobalShortcutDefinition {
  readonly id: GlobalShortcutId;
  readonly label: string;
  readonly description: string;
  readonly section: 'Navigation' | 'Panels' | 'Appearance' | 'Help';
  /** Primary key character (lowercase). */
  readonly key: string;
  /** Physical KeyboardEvent.code fallback (useful on macOS when Alt remaps event.key). */
  readonly code?: string;
  readonly mod?: boolean;
  readonly alt?: boolean;
  readonly shift?: boolean;
  /** When true, ignore the shortcut while focus is inside inputs, editors, or contentEditable. */
  readonly ignoreInEditable?: boolean;
}

export const GLOBAL_SHORTCUTS: readonly GlobalShortcutDefinition[] = [
  {
    id: 'palette',
    label: 'Quick jump',
    description: 'Open command palette to search tools and actions',
    section: 'Navigation',
    key: 'k',
    code: 'KeyK',
    mod: true,
  },
  {
    id: 'goHome',
    label: 'Go to Home',
    description: 'Return to the Workbench catalog overview',
    section: 'Navigation',
    key: 'h',
    code: 'KeyH',
    mod: true,
    alt: true,
  },
  {
    id: 'toggleSidebar',
    label: 'Toggle tools sidebar',
    description: 'Show or hide the left tools panel',
    section: 'Panels',
    key: 'b',
    code: 'KeyB',
    mod: true,
  },
  {
    id: 'toggleOptions',
    label: 'Toggle options panel',
    description: 'Show or hide the right options drawer',
    section: 'Panels',
    key: 'b',
    code: 'KeyB',
    mod: true,
    alt: true,
  },
  {
    id: 'toggleTheme',
    label: 'Toggle dark / light mode',
    description: 'Switch color appearance across UI and editors',
    section: 'Appearance',
    key: 'd',
    code: 'KeyD',
    mod: true,
    alt: true,
  },
  {
    id: 'showShortcuts',
    label: 'Keyboard shortcuts',
    description: 'Show or hide this shortcuts reference',
    section: 'Help',
    key: '?',
    ignoreInEditable: true,
  },
] as const;

const SHORTCUT_MAP = new Map<GlobalShortcutId, GlobalShortcutDefinition>(
  GLOBAL_SHORTCUTS.map((def) => [def.id, def]),
);

export function isMacPlatform(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent)
  );
}

export function getShortcutDefinition(id: GlobalShortcutId): GlobalShortcutDefinition {
  return SHORTCUT_MAP.get(id)!;
}

export function formatShortcut(id: GlobalShortcutId, isMac: boolean): string {
  const def = SHORTCUT_MAP.get(id);
  if (!def) return '';
  const parts = formatShortcutParts(id, isMac);
  return isMac ? parts.join('') : parts.join('+');
}

export function formatShortcutParts(id: GlobalShortcutId, isMac: boolean): string[] {
  const def = SHORTCUT_MAP.get(id);
  if (!def) return [];
  const parts: string[] = [];
  if (def.mod) parts.push(isMac ? '⌘' : 'Ctrl');
  if (def.alt) parts.push(isMac ? '⌥' : 'Alt');
  if (def.shift) parts.push(isMac ? '⇧' : 'Shift');
  parts.push(def.key.length === 1 ? def.key.toUpperCase() : def.key);
  return parts;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
  const el = target as HTMLElement;
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"], .monaco-editor')) {
    return true;
  }
  return false;
}

export function matchGlobalShortcut(
  event: KeyboardEvent,
  isMac: boolean = isMacPlatform(),
): GlobalShortcutId | null {
  if (event.isComposing || event.repeat) return null;

  // On macOS, Ctrl+K / Ctrl+B / etc. have native readline editing semantics
  // in text fields and editors, so bind `mod` strictly to Cmd (metaKey).
  const hasMod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  const key = event.key.toLowerCase();

  for (const def of GLOBAL_SHORTCUTS) {
    if (Boolean(def.mod) !== hasMod) continue;
    if (Boolean(def.alt) !== event.altKey) continue;

    if (def.id === 'showShortcuts') {
      // Shift+? produces '?' on US/most layouts; allow either shiftKey state as long as key is '?'.
      if (key !== '?') continue;
      if (def.ignoreInEditable && isEditableTarget(event.target)) return null;
      return def.id;
    }

    if (Boolean(def.shift) !== event.shiftKey) continue;

    // When Alt is held on macOS, event.key can be remapped (e.g. Option+B -> '∫'),
    // so fall back to checking event.code.
    const keyMatches = key === def.key || (Boolean(def.alt) && Boolean(def.code) && event.code === def.code);
    if (!keyMatches) continue;

    if (def.ignoreInEditable && isEditableTarget(event.target)) return null;
    return def.id;
  }

  return null;
}
