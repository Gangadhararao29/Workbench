import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { LinqAssistant } from './linq-assistant';

describe('LinqAssistant', () => {
  let fixture: ComponentFixture<LinqAssistant>;
  let component: LinqAssistant;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LinqAssistant],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const inst = instanceService.open('linq-assistant');

    fixture = TestBed.createComponent(LinqAssistant);
    component = fixture.componentInstance;
    component.instanceId = inst.id;
    fixture.detectChanges();
  });

  it('translates SQL SELECT queries into EF Core LINQ', () => {
    component.contextVar.set('appDb');
    component.sqlInput.set('SELECT TOP 10 Id, Name FROM Users WHERE IsActive = 1 ORDER BY Name ASC');
    fixture.detectChanges();

    expect(component.translation().linqCode).toContain('appDb.Users');
    expect(component.translation().linqCode).toContain('.Where(');
    expect(component.translation().linqCode).toContain('.Take(10)');
  });
});
