import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CurlConverter } from './curl-converter';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('CurlConverter Component', () => {
  let component: CurlConverter;
  let fixture: ComponentFixture<CurlConverter>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CurlConverter],
    }).compileComponents();

    const instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('curl-converter');
    fixture = TestBed.createComponent(CurlConverter);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create and initialize with converted C# code', () => {
    expect(component).toBeTruthy();
    expect(component.selectedTech()).toBe('csharp');
    expect(component.selectedType()).toBe('httpclient');
    expect(component.result()).toContain('HttpClient');
  });

  it('should switch technology to React', () => {
    component.onTechChange('react');
    expect(component.selectedTech()).toBe('react');
    expect(component.result()).toContain('export function ApiComponent');
    expect(component.result()).toContain("import axios from 'axios'");
  });

  it('should switch technology to Vanilla JS and support Fetch and Axios', () => {
    component.onTechChange('vanilla-js');
    component.onTypeChange('fetch');
    expect(component.result()).toContain('fetch(');

    component.onTypeChange('axios');
    expect(component.result()).toContain('axios.');
  });

  it('should convert to Angular HttpClient', () => {
    component.onTechChange('angular');
    component.onTypeChange('httpclient');
    expect(component.result()).toContain('@angular/common/http');
    expect(component.result()).toContain('inject(HttpClient)');
  });

  it('should convert to Python Requests', () => {
    component.onTechChange('python');
    component.onTypeChange('requests');
    expect(component.result()).toContain('import requests');
  });

  it('should convert to Java HttpClient', () => {
    component.onTechChange('java');
    component.onTypeChange('httpclient');
    expect(component.result()).toContain('java.net.http.HttpClient');
  });

  it('should handle invalid cURL input with clear error message', () => {
    component.onInputChange('curl -X GET');
    expect(component.errorMessage()).toBeTruthy();
    expect(component.result()).toBe('');
    expect(component.parsedRequest()).toBeNull();
  });

  it('should clear all state when clear is called', () => {
    component.clear();
    expect(component.input()).toBe('');
    expect(component.result()).toBe('');
    expect(component.parsedRequest()).toBeNull();
  });

  it('persists imported cURL commands and generated code in local tool state', async () => {
    const authCurl =
      'curl -X GET "https://api.example.com/users?access_token=query-secret" -H "Authorization: Bearer imported-secret"';
    component.onInputChange(authCurl);
    fixture.detectChanges();
    await fixture.whenStable();

    const savedState = TestBed.inject(InstanceService).activeInstance()?.state;
    expect(component.input()).toBe(authCurl);
    expect(component.result()).toContain('imported-secret');
    expect(savedState?.input['document']).toBe(authCurl);
    expect(savedState?.output['document']).toContain('imported-secret');
  });

  it('minimizes cURL input to a pinned side tab and reopens without persisting collapse state', () => {
    const host = fixture.nativeElement as HTMLElement;
    const splitEl = host.querySelector('.wb-split');
    expect(splitEl?.classList.contains('curl-split')).toBe(true);
    expect(splitEl?.classList.contains('wb-split--stacked-input-compact')).toBe(false);

    const minimizeBtn = host.querySelector(
      'button[aria-label="Minimize cURL command"]',
    ) as HTMLButtonElement | null;
    expect(minimizeBtn).toBeTruthy();

    minimizeBtn?.click();
    fixture.detectChanges();

    expect(component.inputCollapsed()).toBe(true);
    expect(splitEl?.classList.contains('wb-split--input-collapsed')).toBe(true);
    expect(host.querySelector('.wb-pane--pinned')).toBeTruthy();
    expect(host.querySelector('app-code-editor[ariaLabel="cURL command input"]')).toBeTruthy();

    const savedOptions = TestBed.inject(InstanceService).activeInstance()?.state.options;
    expect(savedOptions).not.toHaveProperty('inputCollapsed');

    const expandBtn = host.querySelector(
      'button[aria-label="Expand cURL command"]',
    ) as HTMLButtonElement | null;
    expect(expandBtn).toBeTruthy();
    expandBtn?.click();
    fixture.detectChanges();

    expect(component.inputCollapsed()).toBe(false);
    expect(host.querySelector('.wb-pinned-tab')).toBeNull();
  });

  it('shows error indicator on pinned bar when cURL input is invalid', () => {
    component.onInputChange('curl -X GET');
    component.inputCollapsed.set(true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.wb-pinned-tab--error')).toBeTruthy();
    expect(host.querySelector('.wb-pinned-tab-dot')).toBeTruthy();
  });

  it('places the Copy button in the generated code pane header instead of the top bar', () => {
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.curl-topbar button[aria-label="Copy generated code"]')).toBeNull();
    expect(host.querySelector('.curl-topbar .wb-primary-btn')).toBeNull();

    const outputCopyBtn = host.querySelector(
      '.wb-pane:last-child .wb-pane-header button[aria-label="Copy generated code"]',
    ) as HTMLButtonElement | null;
    expect(outputCopyBtn).toBeTruthy();
    expect(outputCopyBtn?.classList.contains('wb-ghost-btn')).toBe(true);
    expect(outputCopyBtn?.classList.contains('wb-ghost-btn--sm')).toBe(true);
    expect(outputCopyBtn?.textContent).toContain('Copy');
  });

  it('places language/mode selectors on the left and a reduced set of examples on the right', () => {
    const host = fixture.nativeElement as HTMLElement;
    const groups = host.querySelectorAll('.curl-topbar .wb-bar-group');
    expect(groups).toHaveLength(2);
    expect(groups[0].querySelector('#tech-selector')).toBeTruthy();
    expect(groups[0].querySelector('#type-selector')).toBeTruthy();
    expect(groups[1].classList.contains('curl-presets')).toBe(true);
    expect(groups[1].querySelectorAll('button')).toHaveLength(3);
  });
});
