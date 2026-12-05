import { ComponentFixture, TestBed } from '@angular/core/testing';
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
});
