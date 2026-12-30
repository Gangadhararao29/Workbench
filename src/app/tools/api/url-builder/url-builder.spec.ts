import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { UrlBuilder } from './url-builder';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('UrlBuilder', () => {
  let component: UrlBuilder;
  let fixture: ComponentFixture<UrlBuilder>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UrlBuilder],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('url-builder');
    fixture = TestBed.createComponent(UrlBuilder);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('parses a full URL into scheme, host, port, path, params, and hash', () => {
    component.parseFromRawUrl('https://service.dev:9000/v2/items?q=hello+world&limit=10#results');

    expect(component.protocol()).toBe('https');
    expect(component.host()).toBe('service.dev');
    expect(component.port()).toBe('9000');
    expect(component.pathname()).toBe('/v2/items');
    expect(component.hash()).toBe('results');
    expect(component.params()).toEqual([
      { key: 'q', value: 'hello world', enabled: true },
      { key: 'limit', value: '10', enabled: true },
    ]);
  });

  it('rebuilds encoded URLs and respects sidebar sorting & trailing slash options', () => {
    component.protocol.set('https');
    component.host.set('api.test');
    component.port.set('');
    component.pathname.set('/users');
    component.hash.set('');
    component.params.set([
      { key: 'z', value: 'last', enabled: true },
      { key: 'a', value: 'first item', enabled: true },
    ]);

    const id = component.instanceId;
    instanceService.updateState(id, {
      options: { encodingMode: 'rfc3986', trailingSlash: 'add', sortParams: true },
    });

    expect(component.builtUrl()).toBe('https://api.test/users/?a=first%20item&z=last');
  });

  it('persists URL credentials and query values in local tool state', async () => {
    component.parseFromRawUrl(
      'https://alice:secret@example.test/items?access_token=query-secret&filter=active',
    );
    fixture.detectChanges();
    await fixture.whenStable();

    const savedInput = instanceService.activeInstance()?.state.input;
    expect(savedInput?.['rawUrl']).toBe(
      'https://alice:secret@example.test/items?access_token=query-secret&filter=active',
    );
    expect(savedInput?.['username']).toBe('alice');
    expect(savedInput?.['password']).toBe('secret');
    expect(savedInput?.['params']).toEqual([
      { key: 'access_token', value: 'query-secret', enabled: true },
      { key: 'filter', value: 'active', enabled: true },
    ]);
    expect(instanceService.activeInstance()?.state.output['builtUrl']).toContain('query-secret');
  });

  it('places the copy icon button inside the built URL field and toggles copied state', async () => {
    const fieldEl: HTMLElement | null = fixture.nativeElement.querySelector('.built-url-field');
    const copyBtn: HTMLButtonElement | null = fieldEl?.querySelector('.built-url-copy-btn') ?? null;
    const originalClipboard = navigator.clipboard;
    Object.assign(navigator, {
      clipboard: {
        ...originalClipboard,
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });

    try {
      expect(fieldEl).not.toBeNull();
      expect(copyBtn).not.toBeNull();
      expect(copyBtn?.getAttribute('aria-label')).toBe('Copy Built URL');
      expect(fixture.nativeElement.querySelector('.output-card .card-head button')).toBeNull();

      copyBtn?.click();
      await vi.waitFor(() => expect(component.copied()).toBe(true));
      fixture.detectChanges();

      expect(copyBtn?.classList.contains('copied')).toBe(true);
    } finally {
      Object.assign(navigator, { clipboard: originalClipboard });
    }
  });
});
