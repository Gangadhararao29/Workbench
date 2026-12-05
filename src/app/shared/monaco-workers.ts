import * as monaco from 'monaco-editor';

let workerConfigured = false;

function monacoWorkerUrl(path: string): URL {
  return new URL(`assets/monaco/vs/${path}`, document.baseURI);
}

function disableWorkerBackedLanguageFeatures(): void {
  const disabledFeatures = {
    completionItems: false,
    hovers: false,
    documentSymbols: false,
    definitions: false,
    references: false,
    documentHighlights: false,
    rename: false,
    diagnostics: false,
    documentFormattingEdits: false,
    documentRangeFormattingEdits: false,
    signatureHelp: false,
    onTypeFormattingEdits: false,
    codeActions: false,
    inlayHints: false,
    foldingRanges: false,
    selectionRanges: false,
    colors: false,
    tokens: false,
  };

  (monaco as any).typescript?.typescriptDefaults?.setModeConfiguration?.(disabledFeatures);
  (monaco as any).typescript?.javascriptDefaults?.setModeConfiguration?.(disabledFeatures);
  (monaco as any).json?.jsonDefaults?.setModeConfiguration?.(disabledFeatures);
  (monaco as any).css?.cssDefaults?.setModeConfiguration?.(disabledFeatures);
  (monaco as any).html?.htmlDefaults?.setModeConfiguration?.(disabledFeatures);
}

/**
 * Configures global Monaco Editor web worker resolution once per application lifecycle.
 */
export function configureMonacoWorkers(): void {
  if (workerConfigured || (globalThis as any).MonacoEnvironment?.getWorker) {
    workerConfigured = true;
    return;
  }

  if (typeof Worker === 'undefined') {
    disableWorkerBackedLanguageFeatures();
  }

  (globalThis as any).MonacoEnvironment = {
    getWorker(_: string, label: string) {
      if (typeof Worker === 'undefined') {
        return {
          postMessage: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          terminate: () => {},
          onmessage: null,
          onerror: null,
        } as any;
      }

      if (label === 'json') {
        return new Worker(monacoWorkerUrl('language/json/json.worker.js'), { type: 'module' });
      }
      if (label === 'css' || label === 'scss' || label === 'less') {
        return new Worker(monacoWorkerUrl('language/css/css.worker.js'), { type: 'module' });
      }
      if (label === 'html' || label === 'handlebars' || label === 'razor') {
        return new Worker(monacoWorkerUrl('language/html/html.worker.js'), { type: 'module' });
      }
      if (label === 'typescript' || label === 'javascript') {
        return new Worker(monacoWorkerUrl('language/typescript/ts.worker.js'), { type: 'module' });
      }
      return new Worker(monacoWorkerUrl('editor/editor.worker.js'), { type: 'module' });
    },
  };

  workerConfigured = true;
}
