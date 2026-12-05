import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { OptionsPanel } from '../../../shell/options-panel/options-panel';
import { ApiGenerator } from './api-generator';

describe('ApiGenerator state restoration, options sidebar, and IDE explorer', () => {
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ApiGenerator, OptionsPanel],
    }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
  });

  it('keeps the existing Angular Signals Resource default for new instances', () => {
    const instance = instanceService.open('api-generator');
    const fixture: ComponentFixture<ApiGenerator> = TestBed.createComponent(ApiGenerator);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    expect(fixture.componentInstance.framework()).toBe('angular');
    expect(fixture.componentInstance.pattern()).toBe('signals-resource');
    expect(fixture.componentInstance.files().map((f) => f.path)).toEqual([
      'services/product.service.ts',
      'constants/product.constants.ts',
      'models/product.models.ts',
      'interceptors/product.interceptors.ts',
      'services/product.service.spec.ts',
      'components/product.component.ts',
    ]);
  });

  it('renders a left folder-tree sidebar and updates preview on file selection', () => {
    const instance = instanceService.open('api-generator');
    const fixture: ComponentFixture<ApiGenerator> = TestBed.createComponent(ApiGenerator);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const fileButtons = el.querySelectorAll('.fg-file-sidebar .file-item');
    expect(fileButtons.length).toBe(fixture.componentInstance.files().length);
    expect(fixture.componentInstance.activeFile()?.path).toBe('services/product.service.ts');

    const constantsFile = fixture.componentInstance
      .files()
      .find((f) => f.folder === 'constants')!;
    fixture.componentInstance.selectFile(constantsFile);
    fixture.detectChanges();

    expect(fixture.componentInstance.activeFile()?.path).toBe('constants/product.constants.ts');
    expect(el.querySelector('.editor-breadcrumb')?.textContent).toContain(
      'constants/product.constants.ts',
    );
  });

  it('syncs sidebar options from OptionsPanel into ApiGenerator via ToolState', () => {
    const instance = instanceService.open('api-generator');
    const apiFixture = TestBed.createComponent(ApiGenerator);
    apiFixture.componentRef.setInput('instanceId', instance.id);
    apiFixture.detectChanges();

    const optionsFixture = TestBed.createComponent(OptionsPanel);
    optionsFixture.componentRef.setInput('instance', instance);
    optionsFixture.detectChanges();

    expect(optionsFixture.nativeElement.textContent).toContain('Auth Bearer Header');

    optionsFixture.componentInstance.update('includeAuth', false);
    optionsFixture.componentInstance.update('includeErrorHandling', false);
    apiFixture.detectChanges();

    expect(apiFixture.componentInstance.includeAuth()).toBe(false);
    expect(apiFixture.componentInstance.includeErrorHandling()).toBe(false);
    expect(
      apiFixture.componentInstance.files().some((f) => f.folder === 'interceptors'),
    ).toBe(false);
  });

  it('restores generator inputs and options, including legacy activeTab, then saves changes', () => {
    const instance = instanceService.open('api-generator');
    instanceService.updateState(instance.id, {
      input: { resourceName: 'Customer', endpoint: '/v2/customers/{id}', method: 'PATCH' },
      options: {
        framework: 'react',
        pattern: 'custom-hook',
        mode: 'single',
        includeErrorHandling: false,
        includeCancellation: true,
        includeAuth: false,
        includePagination: false,
        includeTsDoc: false,
        activeTab: 'tests',
      },
    });

    const fixture: ComponentFixture<ApiGenerator> = TestBed.createComponent(ApiGenerator);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.framework()).toBe('react');
    expect(component.pattern()).toBe('custom-hook');
    expect(component.mode()).toBe('single');
    expect(component.resourceName()).toBe('Customer');
    expect(component.endpoint()).toBe('/v2/customers/{id}');
    expect(component.method()).toBe('PATCH');
    expect(component.selectedFilePath()).toBe('tests/customer.test.ts');
    expect(component.includeErrorHandling()).toBe(false);
    expect(component.activeCode()).toContain('Customer');
    expect(
      component.files().find((f) => f.path === 'constants/customer.constants.ts')?.content,
    ).toContain("export const CUSTOMER_API_URL = '/v2/customers';");

    component.setMode('crud');
    fixture.detectChanges();
    expect(instanceService.getState(instance.id)?.options['mode']).toBe('crud');
  });
});
