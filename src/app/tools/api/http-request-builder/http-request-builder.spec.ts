import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { HttpRequestBuilder } from './http-request-builder';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('HttpRequestBuilder', () => {
  let component: HttpRequestBuilder;
  let fixture: ComponentFixture<HttpRequestBuilder>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HttpRequestBuilder],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('http-request-builder');
    fixture = TestBed.createComponent(HttpRequestBuilder);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('interpolates active environment variables across URL, headers, and body', () => {
    component.activeEnvironmentId = 'env-demo';
    component.url = '{{baseUrl}}/users/{{userId}}';
    component.headers = [{ key: 'X-User', value: '{{userId}}', enabled: true }];

    expect(component.getEffectiveUrl()).toBe('https://jsonplaceholder.typicode.com/users/1');
    expect(component.getEffectiveHeaders()['X-User']).toBe('1');
  });

  it('saves and restores requests in collections and applies header presets', () => {
    component.method = 'POST';
    component.url = 'https://api.example.com/orders';
    component.saveCollectionName = 'Orders';
    component.saveRequestName = 'Create Order';
    component.saveToCollection();

    expect(component.collections()).toHaveLength(1);
    const saved = component.collections()[0];
    expect(saved.collection).toBe('Orders');
    expect(saved.name).toBe('Create Order');

    component.applyHeaderPreset('No-Cache JSON');
    expect(component.headers.some((h) => h.key === 'Cache-Control' && h.value === 'no-cache')).toBe(true);

    component.deleteFromCollection(saved.id);
    expect(component.collections()).toHaveLength(0);
  });

  it('renders request and response cards inside the split layout container', () => {
    const split = fixture.nativeElement.querySelector('.request-response-layout');
    expect(split).toBeTruthy();
    expect(split?.querySelector('.request-card')).toBeTruthy();
    expect(split?.querySelector('.response-card')).toBeTruthy();
  });

  it('saves and restores full authentication credentials and resets on unauthenticated request', () => {
    component.authType = 'bearer';
    component.authToken = 'secret-jwt-token';
    component.saveCollectionName = 'Auth';
    component.saveRequestName = 'Bearer Req';
    component.saveToCollection();

    component.authType = 'apikey';
    component.authApiKeyName = 'X-Custom-Key';
    component.authApiKeyValue = 'key-999';
    component.authApiKeyLocation = 'query';
    component.saveRequestName = 'API Key Req';
    component.saveToCollection();

    const [apiKeyItem, bearerItem] = component.collections();
    expect(bearerItem.authToken).toBe('secret-jwt-token');

    component.authType = 'none';
    component.authToken = '';
    component.loadFromCollection(bearerItem);
    expect(component.authType).toBe('bearer');
    expect(component.authToken).toBe('secret-jwt-token');

    component.loadFromCollection(apiKeyItem);
    expect(component.authType).toBe('apikey');
    expect(component.authToken).toBe('');
    expect(component.authApiKeyName).toBe('X-Custom-Key');
    expect(component.authApiKeyValue).toBe('key-999');
    expect(component.authApiKeyLocation).toBe('query');
  });

  it('excludes authentication values from automatically saved tool state', async () => {
    component.url = 'https://api.example.com/users?access_token=query-secret&filter=active';
    component.params = [
      { key: 'access_token', value: 'query-secret', enabled: true },
      { key: 'filter', value: 'active', enabled: true },
    ];
    component.headers = [
      { key: 'Authorization', value: 'Bearer header-secret', enabled: true },
      { key: 'X-API-Key', value: 'header-api-secret', enabled: true },
      { key: 'Accept', value: 'application/json', enabled: true },
    ];
    component.authType = 'bearer';
    component.authToken = 'auth-secret';
    component.authUsername = 'private-user';
    component.authPassword = 'password-secret';
    component.authApiKeyValue = 'api-key-secret';
    component.curlImportInput = 'curl -H "Authorization: Bearer imported-secret"';

    fixture.detectChanges();
    await fixture.whenStable();

    const savedInput = instanceService.activeInstance()?.state.input;
    expect(savedInput?.['url']).toBe('https://api.example.com/users?access_token=&filter=active');
    expect(savedInput?.['params']).toEqual([
      { key: 'access_token', value: '', enabled: true },
      { key: 'filter', value: 'active', enabled: true },
    ]);
    expect(savedInput?.['headers']).toEqual([
      { key: 'Authorization', value: '', enabled: true },
      { key: 'X-API-Key', value: '', enabled: true },
      { key: 'Accept', value: 'application/json', enabled: true },
    ]);
    expect(savedInput?.['authToken']).toBe('');
    expect(savedInput?.['authUsername']).toBe('');
    expect(savedInput?.['authPassword']).toBe('');
    expect(savedInput?.['authApiKeyValue']).toBe('');
    expect(savedInput?.['curlImportInput']).toBe('');
    expect(component.authToken).toBe('auth-secret');
  });

  it('redacts credential values from older automatically saved tool state on restore', async () => {
    const instanceId = component.instanceId;
    fixture.destroy();
    instanceService.updateState(instanceId, {
      input: {
        authToken: 'legacy-auth-token',
        authPassword: 'legacy-password',
        authApiKeyValue: 'legacy-api-key',
        headers: [{ key: 'Authorization', value: 'Bearer legacy-header-token', enabled: true }],
        params: [{ key: 'client_secret', value: 'legacy-query-secret', enabled: true }],
      },
    });

    fixture = TestBed.createComponent(HttpRequestBuilder);
    component = fixture.componentInstance;
    component.instanceId = instanceId;
    fixture.detectChanges();
    await fixture.whenStable();

    const savedInput = instanceService.activeInstance()?.state.input;
    expect(component.authToken).toBe('');
    expect(component.authPassword).toBe('');
    expect(component.authApiKeyValue).toBe('');
    expect(component.headers[0].value).toBe('');
    expect(component.params[0].value).toBe('');
    expect(savedInput?.['authToken']).toBe('');
    expect(savedInput?.['authPassword']).toBe('');
    expect(savedInput?.['authApiKeyValue']).toBe('');
  });

  it('surfaces cURL import parse errors and restores auth and form-data from valid cURL', () => {
    component.curlImportInput = 'curl "unclosed';
    component.importCurl();
    expect(component.curlImportError()).toContain('Unclosed');

    component.curlImportInput = `curl -X POST "https://api.example.com/upload" -H "Authorization: Bearer abc123" -F "name=demo"`;
    component.importCurl();
    expect(component.curlImportError()).toBe('');
    expect(component.authType).toBe('bearer');
    expect(component.authToken).toBe('abc123');
    expect(component.bodyType).toBe('form');
    expect(component.formEncodeMode).toBe('multipart');
    expect(component.formFields).toEqual([{ key: 'name', value: 'demo', enabled: true }]);
  });

  it('prevents stale responses when a newer request resolves first and supports cancellation', async () => {
    let resolveFirst!: (val: Response) => void;
    let resolveSecond!: (val: Response) => void;
    let callCount = 0;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      callCount++;
      const idx = callCount;
      return new Promise<Response>((res, rej) => {
        if (idx === 1) resolveFirst = res;
        else resolveSecond = res;
        init?.signal?.addEventListener('abort', () => {
          rej(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });

    try {
      component.url = 'https://api.example.com/slow';
      const firstPromise = component.send();
      component.url = 'https://api.example.com/fast';
      const secondPromise = component.send();

      resolveSecond(new Response(JSON.stringify({ order: 'second' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));
      await secondPromise;

      resolveFirst(new Response(JSON.stringify({ order: 'stale-first' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));
      await firstPromise;

      expect(component.responseBody()).toContain('second');
      expect(component.responseBody()).not.toContain('stale-first');

      // Test manual cancellation
      const pending = component.send();
      expect(component.loading()).toBe(true);
      component.cancelRequest();
      expect(component.loading()).toBe(false);
      expect(component.errorKind()).toBe('cancelled');
      await pending;
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
