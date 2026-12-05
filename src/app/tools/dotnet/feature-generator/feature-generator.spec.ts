import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FeatureGenerator } from './feature-generator';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('FeatureGenerator', () => {
  let component: FeatureGenerator;
  let fixture: ComponentFixture<FeatureGenerator>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FeatureGenerator],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('feature-generator');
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
});

