import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FeatureGenerator } from './feature-generator';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState } from '../../../core/tool/tool-state';

describe('FeatureGenerator', () => {
  let component: FeatureGenerator;
  let fixture: ComponentFixture<FeatureGenerator>;
  let instanceService: InstanceService;
  let instanceId: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FeatureGenerator],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('feature-generator');
    instanceId = instance.id;
    fixture = TestBed.createComponent(FeatureGenerator);
    fixture.componentRef.setInput('instanceId', instance.id);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('renders a left file-tree sidebar and shows only the selected file on the right', () => {
    const el = fixture.nativeElement as HTMLElement;
    const fileButtons = el.querySelectorAll('.fg-file-sidebar .file-item');
    expect(fileButtons.length).toBe(component.files().length);
    expect(component.activeFile()?.fileName).toBe('Product.cs');

    const controllerFile = component.files().find((f) => f.fileName === 'ProductController.cs')!;
    component.selectFile(controllerFile);
    fixture.detectChanges();
    expect(component.activeFile()?.fileName).toBe('ProductController.cs');
    expect(el.querySelector('.editor-breadcrumb')?.textContent).toContain('ProductController.cs');
  });

  it('organizes folders as a nested collapsible tree with depth indentation', () => {
    const rows = component.treeRows();
    const srcRow = rows.find((r) => r.type === 'folder' && r.path === 'src');
    const domainRow = rows.find((r) => r.type === 'folder' && r.path === 'src/MyApp.Domain');
    const entitiesRow = rows.find((r) => r.type === 'folder' && r.path === 'src/MyApp.Domain/Entities');
    const productRow = rows.find((r) => r.type === 'file' && r.name === 'Product.cs');

    expect(srcRow?.depth).toBe(0);
    expect(domainRow?.depth).toBe(1);
    expect(entitiesRow?.depth).toBe(2);
    expect(productRow?.depth).toBe(3);

    component.toggleFolder('src/MyApp.Domain');
    fixture.detectChanges();
    expect(component.treeRows().some((r) => r.type === 'file' && r.name === 'Product.cs')).toBe(false);

    component.expandAllFolders();
    fixture.detectChanges();
    expect(component.treeRows().some((r) => r.type === 'file' && r.name === 'Product.cs')).toBe(true);
  });

  it('regenerates files reactively when ToolState options change from the options panel', async () => {
    const panelToolState = new ToolState(instanceService, instanceId);

    panelToolState.updateOptions({ architectureStyle: 'minimal-api', includeTests: false });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.architectureStyle()).toBe('minimal-api');
    expect(component.includeTests()).toBe(false);
    expect(component.files().some((f) => f.fileName === 'ProductEndpoints.cs')).toBe(true);
    expect(component.files().some((f) => f.fileName.includes('Tests'))).toBe(false);

    panelToolState.updateOptions({ includeFrontend: true, frontendFramework: 'react' });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.files().some((f) => f.fileName.endsWith('.ts') || f.fileName.endsWith('.tsx'))).toBe(true);

    // Changing local input/selection should not clobber sidebar options
    component.feature.set('Order');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.architectureStyle()).toBe('minimal-api');
    expect(component.files().some((f) => f.fileName === 'OrderEndpoints.cs')).toBe(true);
  });

  it('surfaces invalid restored property types instead of emitting unsafe source', () => {
    component.properties.set([{ name: 'Name', type: 'string; public string Injected' }]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'Unsupported C# type',
    );
    expect(component.files()).toEqual([]);
  });
});

