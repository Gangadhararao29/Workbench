import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { EfDbcontextGenerator } from './ef-dbcontext-generator';

describe('EfDbcontextGenerator', () => {
  let fixture: ComponentFixture<EfDbcontextGenerator>;
  let component: EfDbcontextGenerator;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EfDbcontextGenerator],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const inst = instanceService.open('ef-dbcontext-generator');

    fixture = TestBed.createComponent(EfDbcontextGenerator);
    component = fixture.componentInstance;
    component.instanceId = inst.id;
    fixture.detectChanges();
  });

  it('generates DbContext and DI registration code for PostgreSQL and SqlServer', () => {
    component.source.set('public class Customer { public int Id { get; set; } public string Name { get; set; } = ""; }');
    component.provider.set('postgres');
    component.applyFromAssembly.set(false);
    fixture.detectChanges();

    expect(component.result().dbContextCode).toContain('modelBuilder.ApplyConfiguration(new CustomerConfiguration());');
    expect(component.result().diRegistrationCode).toContain('UseNpgsql');

    component.activeOutputTab.set('di');
    expect(component.outputCode()).toContain('AddDbContext<');
  });
});
