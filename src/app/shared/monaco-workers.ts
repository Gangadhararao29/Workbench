let workerConfigured = false;

function monacoWorkerUrl(path: string): URL {
  return new URL(`assets/monaco/vs/${path}`, document.baseURI);
}

/**
 * Configures global Monaco Editor web worker resolution once per application lifecycle.
 */
export function configureMonacoWorkers(): void {
  if (workerConfigured || (globalThis as any).MonacoEnvironment?.getWorker) {
    workerConfigured = true;
    return;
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
