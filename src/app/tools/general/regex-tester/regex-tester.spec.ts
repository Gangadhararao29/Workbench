import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { RegexTester } from './regex-tester';

describe('RegexTester', () => {
  let fixture: ComponentFixture<RegexTester>;
  let component: RegexTester;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RegexTester],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const inst = instanceService.open('regex-tester');

    fixture = TestBed.createComponent(RegexTester);
    component = fixture.componentInstance;
    component.instanceId = inst.id;
    fixture.detectChanges();
  });

  it('evaluates valid patterns and reports syntax errors safely', () => {
    expect(component.regexError()).toBe('');

    component.pattern.set('(');
    expect(component.regexError()).toBeTruthy();

    component.pattern.set('\\d+');
    component.testCases.set([{ id: '1', text: 'item 42 and 99' }]);
    expect(component.regexError()).toBe('');
  });
});
