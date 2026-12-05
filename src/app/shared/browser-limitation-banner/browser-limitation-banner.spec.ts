import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { DISMISSED_BANNERS_STORAGE_KEY } from '../../core/app-data.service';
import { BrowserLimitationBanner } from './browser-limitation-banner';

describe('BrowserLimitationBanner', () => {
  beforeEach(async () => {
    try {
      window?.localStorage?.clear();
    } catch {}

    await TestBed.configureTestingModule({
      imports: [BrowserLimitationBanner],
    }).compileComponents();
  });

  function createBanner(
    title = 'Browser HTTP Client Limitations',
    options?: { summary?: string; details?: string[]; storageKey?: string },
  ): ComponentFixture<BrowserLimitationBanner> {
    const fixture = TestBed.createComponent(BrowserLimitationBanner);
    fixture.componentInstance.title = title;
    if (options?.summary !== undefined) {
      fixture.componentInstance.summary = options.summary;
    }
    if (options?.details !== undefined) {
      fixture.componentInstance.details = options.details;
    }
    if (options?.storageKey !== undefined) {
      fixture.componentInstance.storageKey = options.storageKey;
    }
    fixture.detectChanges();
    return fixture;
  }

  it('renders a close icon button on the right with an accessible label', () => {
    const fixture = createBanner('Browser HTTP Client Limitations', {
      summary: 'Subject to CORS.',
      details: ['Detail 1'],
    });

    const closeBtn = fixture.nativeElement.querySelector(
      'button.browser-notice-close',
    ) as HTMLButtonElement | null;
    expect(closeBtn).not.toBeNull();
    expect(closeBtn?.getAttribute('aria-label')).toBe('Dismiss Browser HTTP Client Limitations');
    expect(fixture.nativeElement.querySelector('.browser-notice')).not.toBeNull();
    expect(fixture.nativeElement.hasAttribute('hidden')).toBe(false);
  });

  it('hides the banner and stores the dismissed state in localStorage when closed', () => {
    const fixture = createBanner('Browser HTTP Client Limitations');

    const closeBtn = fixture.nativeElement.querySelector(
      'button.browser-notice-close',
    ) as HTMLButtonElement;
    closeBtn.dispatchEvent(new MouseEvent('click', { bubbles: false }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.browser-notice')).toBeNull();
    expect(fixture.nativeElement.hasAttribute('hidden')).toBe(true);
    expect(JSON.parse(localStorage.getItem(DISMISSED_BANNERS_STORAGE_KEY) ?? '[]')).toEqual([
      'Browser HTTP Client Limitations',
    ]);
  });

  it('stays hidden across re-initialization once dismissed, without hiding other banners', () => {
    const first = createBanner('Browser HTTP Client Limitations');
    (
      first.nativeElement.querySelector('button.browser-notice-close') as HTMLButtonElement
    ).dispatchEvent(new MouseEvent('click', { bubbles: false }));
    first.detectChanges();

    const reopened = createBanner('Browser HTTP Client Limitations');
    expect(reopened.nativeElement.querySelector('.browser-notice')).toBeNull();
    expect(reopened.nativeElement.hasAttribute('hidden')).toBe(true);

    const otherBanner = createBanner('Web Worker Sandbox');
    expect(otherBanner.nativeElement.querySelector('.browser-notice')).not.toBeNull();
    expect(otherBanner.nativeElement.hasAttribute('hidden')).toBe(false);
  });

  it('supports a custom storageKey and handles malformed localStorage values safely', () => {
    localStorage.setItem(DISMISSED_BANNERS_STORAGE_KEY, '{not-valid-json');

    const fixture = createBanner('Command Builder', { storageKey: 'ef-migrations-banner' });
    expect(fixture.nativeElement.querySelector('.browser-notice')).not.toBeNull();

    (
      fixture.nativeElement.querySelector('button.browser-notice-close') as HTMLButtonElement
    ).dispatchEvent(new MouseEvent('click', { bubbles: false }));
    fixture.detectChanges();

    expect(JSON.parse(localStorage.getItem(DISMISSED_BANNERS_STORAGE_KEY) ?? '[]')).toEqual([
      'ef-migrations-banner',
    ]);
  });
});
