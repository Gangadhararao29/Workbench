import { Component, effect, input, signal } from '@angular/core';
import {
  getCachedHighlightTokens,
  highlightCodeWithMonaco,
  type HighlightLanguage,
  type HighlightToken,
} from '../../core/engines/code-highlight-engine';

@Component({
  selector: 'pre[appHighlightedCode], code[appHighlightedCode], span[appHighlightedCode]',
  standalone: true,
  template: `@for (tok of tokens(); track $index) {@if (tok.cls) {<span [class]="tok.cls">{{ tok.text }}</span>}@else {{{ tok.text }}}}`,
})
export class HighlightedCode {
  readonly code = input<string | null | undefined>('');
  readonly language = input<HighlightLanguage>('plaintext');

  protected readonly tokens = signal<HighlightToken[]>([]);
  private requestSeq = 0;

  constructor() {
    effect(() => {
      const raw = this.code() ?? '';
      const lang = this.language();
      const seq = ++this.requestSeq;

      if (!raw) {
        this.tokens.set([]);
        return;
      }

      if (lang === 'plaintext') {
        this.tokens.set([{ text: raw, cls: '' }]);
        return;
      }

      const cached = getCachedHighlightTokens(raw, lang);
      if (cached) {
        this.tokens.set(cached);
        return;
      }

      // Render raw plain text immediately so layout and textContent are accurate before Monaco loads.
      this.tokens.set([{ text: raw, cls: '' }]);

      void highlightCodeWithMonaco(raw, lang).then((result) => {
        if (seq !== this.requestSeq) return;
        this.tokens.set(result);
      });
    });
  }
}
