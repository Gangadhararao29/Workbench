import {
  formatShortcut,
  formatShortcutParts,
  isEditableTarget,
  matchGlobalShortcut,
} from './keyboard-shortcuts';

function createKeyEvent(
  init: KeyboardEventInit,
  target?: EventTarget,
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', init);
  if (target) {
    Object.defineProperty(event, 'target', { value: target });
  }
  return event;
}

describe('keyboard-shortcuts', () => {
  describe('matchGlobalShortcut', () => {
    it('matches Ctrl/Cmd+K for palette', () => {
      expect(matchGlobalShortcut(createKeyEvent({ key: 'k', ctrlKey: true }))).toBe('palette');
      expect(matchGlobalShortcut(createKeyEvent({ key: 'K', metaKey: true }))).toBe('palette');
      expect(matchGlobalShortcut(createKeyEvent({ key: 'k', ctrlKey: true, shiftKey: true }))).toBeNull();
      expect(matchGlobalShortcut(createKeyEvent({ key: 'k', ctrlKey: true, altKey: true }))).toBeNull();
    });

    it('matches Ctrl/Cmd+B for toggling tools sidebar without hijacking Ctrl+Shift+B', () => {
      expect(matchGlobalShortcut(createKeyEvent({ key: 'b', ctrlKey: true }))).toBe('toggleSidebar');
      expect(matchGlobalShortcut(createKeyEvent({ key: 'b', metaKey: true }))).toBe('toggleSidebar');
      expect(matchGlobalShortcut(createKeyEvent({ key: 'b', ctrlKey: true, shiftKey: true }))).toBeNull();
    });

    it('matches Ctrl/Cmd+Alt+B for toggling options panel including macOS Option-remapped keys', () => {
      expect(matchGlobalShortcut(createKeyEvent({ key: 'b', ctrlKey: true, altKey: true }))).toBe(
        'toggleOptions',
      );
      expect(
        matchGlobalShortcut(createKeyEvent({ key: '∫', code: 'KeyB', metaKey: true, altKey: true })),
      ).toBe('toggleOptions');
    });

    it('matches Ctrl/Cmd+Alt+D for theme toggle and Ctrl/Cmd+Alt+H for home', () => {
      expect(matchGlobalShortcut(createKeyEvent({ key: 'd', ctrlKey: true, altKey: true }))).toBe(
        'toggleTheme',
      );
      expect(
        matchGlobalShortcut(createKeyEvent({ key: '∂', code: 'KeyD', metaKey: true, altKey: true })),
      ).toBe('toggleTheme');
      expect(matchGlobalShortcut(createKeyEvent({ key: 'h', ctrlKey: true, altKey: true }))).toBe(
        'goHome',
      );
      expect(
        matchGlobalShortcut(createKeyEvent({ key: '˙', code: 'KeyH', metaKey: true, altKey: true })),
      ).toBe('goHome');
    });

    it('matches ? for shortcuts dialog only outside editable targets', () => {
      const div = document.createElement('div');
      const input = document.createElement('input');
      const textarea = document.createElement('textarea');
      const monacoWrap = document.createElement('div');
      monacoWrap.className = 'monaco-editor';
      const monacoChild = document.createElement('span');
      monacoWrap.appendChild(monacoChild);

      expect(matchGlobalShortcut(createKeyEvent({ key: '?', shiftKey: true }, div))).toBe(
        'showShortcuts',
      );
      expect(matchGlobalShortcut(createKeyEvent({ key: '?', shiftKey: true }, input))).toBeNull();
      expect(matchGlobalShortcut(createKeyEvent({ key: '?', shiftKey: true }, textarea))).toBeNull();
      expect(
        matchGlobalShortcut(createKeyEvent({ key: '?', shiftKey: true }, monacoChild)),
      ).toBeNull();
      expect(matchGlobalShortcut(createKeyEvent({ key: '?', ctrlKey: true }, div))).toBeNull();
    });

    it('ignores repeated and IME composing keydown events', () => {
      expect(matchGlobalShortcut(createKeyEvent({ key: 'b', ctrlKey: true, repeat: true }))).toBeNull();
      expect(
        matchGlobalShortcut(createKeyEvent({ key: 'k', ctrlKey: true, isComposing: true })),
      ).toBeNull();
    });
  });

  describe('isEditableTarget', () => {
    it('detects form fields, contentEditable, and monaco-editor descendants', () => {
      const select = document.createElement('select');
      const editable = document.createElement('div');
      editable.setAttribute('contenteditable', 'true');
      const editableChild = document.createElement('span');
      editable.appendChild(editableChild);
      const plain = document.createElement('button');

      expect(isEditableTarget(select)).toBe(true);
      expect(isEditableTarget(editableChild)).toBe(true);
      expect(isEditableTarget(plain)).toBe(false);
      expect(isEditableTarget(null)).toBe(false);
    });
  });

  describe('formatting', () => {
    it('formats shortcut labels and keycap parts for Windows/Linux and macOS', () => {
      expect(formatShortcut('toggleSidebar', false)).toBe('Ctrl+B');
      expect(formatShortcut('toggleSidebar', true)).toBe('⌘B');
      expect(formatShortcut('toggleOptions', false)).toBe('Ctrl+Alt+B');
      expect(formatShortcut('toggleOptions', true)).toBe('⌘⌥B');
      expect(formatShortcutParts('toggleTheme', false)).toEqual(['Ctrl', 'Alt', 'D']);
      expect(formatShortcutParts('showShortcuts', true)).toEqual(['?']);
    });
  });
});
