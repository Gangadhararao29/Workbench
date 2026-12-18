import * as monaco from 'monaco-editor';
import type { ComputedTheme } from '../core/engines/theme-engine';

export function applyMonacoTheme(theme: ComputedTheme): void {
  if (theme.useBuiltinMaterialTokens) {
    monaco.editor.setTheme(theme.monacoThemeName);
    return;
  }

  monaco.editor.defineTheme(theme.monacoThemeName, {
    base: theme.monacoBase,
    inherit: true,
    rules: [],
    colors: theme.monacoColors,
  });
  monaco.editor.setTheme(theme.monacoThemeName);
}
