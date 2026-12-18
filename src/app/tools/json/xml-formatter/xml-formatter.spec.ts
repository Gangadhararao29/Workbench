import { ComponentFixture, TestBed } from '@angular/core/testing';
import { XmlFormatter } from './xml-formatter';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('XmlFormatter', () => {
  let component: XmlFormatter;
  let fixture: ComponentFixture<XmlFormatter>;
  let instanceService: InstanceService;

  const setupComponent = async () => {
    await TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [XmlFormatter],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    fixture = TestBed.createComponent(XmlFormatter);
    component = fixture.componentInstance;
    const instance = instanceService.open('xml-formatter');
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
    return instance;
  };

  it('creates and formats the default XML input', async () => {
    await setupComponent();
    expect(component).toBeTruthy();
    expect(component.validation().valid).toBe(true);
    expect(component.formatted()).toContain('\n  <book id="101">');
    expect(component.errorMessage()).toBe('');
  });

  it('switches between Minify and Beautify and updates indent', async () => {
    await setupComponent();
    component.minify();
    expect(component.compact()).toBe(true);
    expect(component.formatted()).not.toContain('\n');

    component.setIndent(4);
    expect(component.compact()).toBe(false);
    expect(component.formatted()).toContain('\n    <book id="101">');

    component.minify();
    expect(component.compact()).toBe(true);
    component.beautify();
    expect(component.compact()).toBe(false);
    expect(component.formatted()).toContain('\n    <book id="101">');
  });

  it('reports parse errors only when non-empty invalid XML is entered and supports clear/loadExample', async () => {
    await setupComponent();
    component.clear();
    expect(component.xmlInput()).toBe('');
    expect(component.formatted()).toBe('');
    expect(component.errorMessage()).toBe('');

    component.onInputChange('<root><open></wrong></root>');
    expect(component.validation().valid).toBe(false);
    expect(component.errorMessage()).toBeTruthy();
    expect(component.formatted()).toBe('');

    component.loadExample();
    expect(component.validation().valid).toBe(true);
    expect(component.errorMessage()).toBe('');
    expect(component.formatted()).toContain('<catalog>');
  });
});
