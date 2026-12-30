import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HighlightedCode } from './highlighted-code';

@Component({
  standalone: true,
  imports: [HighlightedCode],
  template: `<pre class="test-pre" appHighlightedCode [code]="code" [language]="language"></pre>`,
})
class TestHost {
  code = 'var x = 1;';
  language: 'csharp' | 'plaintext' = 'plaintext';
}

describe('HighlightedCode', () => {
  it('renders plain text synchronously while preserving host class and content', async () => {
    await TestBed.configureTestingModule({ imports: [TestHost] }).compileComponents();
    const fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();

    const pre = fixture.nativeElement.querySelector('.test-pre') as HTMLElement;
    expect(pre.textContent).toBe('var x = 1;');
  });

  it('clears content when code becomes empty', async () => {
    await TestBed.configureTestingModule({ imports: [TestHost] }).compileComponents();
    const fixture = TestBed.createComponent(TestHost);
    fixture.componentInstance.code = '';
    fixture.detectChanges();

    const pre = fixture.nativeElement.querySelector('.test-pre') as HTMLElement;
    expect(pre.textContent).toBe('');
  });
});
